import React, { useEffect, useState } from 'react';
import { Users, Plus, Trash2, Lock, CheckCircle2, Clock, Copy, Radio } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { GroupOrder, MenuItem, Restaurant, UserProfile } from '../types/index.ts';

interface GroupFeastViewProps {
  user: UserProfile | null;
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  onRequireAuth: () => void;
  onOrderFinalized: (orderId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function GroupFeastView({
  user,
  restaurants,
  menuItems,
  onRequireAuth,
  onOrderFinalized,
  onNotify,
}: GroupFeastViewProps) {
  const [groups, setGroups] = useState<GroupOrder[]>([]);
  const [activeGroup, setActiveGroup] = useState<GroupOrder | null>(null);
  const [inviteInput, setInviteInput] = useState('FEAST26');
  const [wsConnected, setWsConnected] = useState(false);

  // Create form state
  const [newTitle, setNewTitle] = useState('Team Lunch Feast');
  const [newRestId, setNewRestId] = useState(restaurants[0]?.id || 'rest_biryani');
  const [newBudget, setNewBudget] = useState(400);
  const [deadlineMins, setDeadlineMins] = useState(45);
  const [myBudget, setMyBudget] = useState(400);

  const loadGroups = async () => {
    try {
      const res = await apiRequest<{ groups: GroupOrder[] }>('/api/groups');
      setGroups(res.groups);
      if (!activeGroup && res.groups.length > 0) {
        setActiveGroup(res.groups[0]);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadGroups();
  }, []);

  useEffect(() => {
    if (!newRestId && restaurants[0]) setNewRestId(restaurants[0].id);
  }, [restaurants]);

  // Real-time WebSocket subscription for active Group Feast room
  useEffect(() => {
    if (!activeGroup) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        setWsConnected(true);
        ws?.send(JSON.stringify({ type: 'subscribe', room: `group:${activeGroup.id}` }));
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as { event: string; payload: GroupOrder };
          if (msg.event === 'group_updated' && msg.payload?.id === activeGroup.id) {
            setActiveGroup(msg.payload);
            setGroups((prev) => prev.map((g) => (g.id === msg.payload.id ? msg.payload : g)));
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => setWsConnected(false);
    } catch {
      setWsConnected(false);
    }
    return () => {
      ws?.close();
    };
  }, [activeGroup?.id]);

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ group: GroupOrder }>('/api/groups/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: inviteInput.trim(), budgetLimit: myBudget }),
      });
      setActiveGroup(res.group);
      onNotify('success', `Joined Group Feast "${res.group.title}"`);
      loadGroups();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to join room.');
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ group: GroupOrder }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          restaurantId: newRestId || restaurants[0]?.id,
          deadlineMinutes: deadlineMins,
          budgetLimit: newBudget,
        }),
      });
      setActiveGroup(res.group);
      onNotify('success', `Room created! Share code ${res.group.inviteCode}`);
      loadGroups();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create room.');
    }
  };

  const handleAddGroupItem = async (menuItemId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!activeGroup) return;
    try {
      const res = await apiRequest<{ group: GroupOrder }>(`/api/groups/${activeGroup.id}/items`, {
        method: 'POST',
        body: JSON.stringify({ menuItemId, quantity: 1 }),
      });
      setActiveGroup(res.group);
      onNotify('success', 'Dish added to shared group bag.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add dish.');
    }
  };

  const handleRemoveGroupItem = async (itemId: string) => {
    if (!activeGroup) return;
    try {
      const res = await apiRequest<{ group: GroupOrder }>(`/api/groups/${activeGroup.id}/items/${itemId}`, {
        method: 'DELETE',
      });
      setActiveGroup(res.group);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to remove item.');
    }
  };

  const handleUpdateBudget = async () => {
    if (!user || !activeGroup) return;
    try {
      const res = await apiRequest<{ group: GroupOrder }>(`/api/groups/${activeGroup.id}/budget`, {
        method: 'PATCH',
        body: JSON.stringify({ budgetLimit: myBudget }),
      });
      setActiveGroup(res.group);
      onNotify('success', `Personal budget updated to ₹${myBudget}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Budget update failed.');
    }
  };

  const handleFinalizeGroup = async () => {
    if (!user || !activeGroup) return;
    try {
      const res = await apiRequest<{ group: GroupOrder; orderId: string }>(
        `/api/groups/${activeGroup.id}/finalize`,
        { method: 'POST' }
      );
      setActiveGroup(res.group);
      onNotify('success', `Group Feast finalized as Order ${res.orderId}!`);
      onOrderFinalized(res.orderId);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Only the organizer can finalize.');
    }
  };

  const kitchenMenu = activeGroup
    ? menuItems.filter((m) => m.restaurantId === activeGroup.restaurantId && m.isAvailable)
    : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" /> Real-Time Collaborative Ordering
          </p>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
            Group Feast AI — Shared Cart & Auto Split Bill
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Invite friends or teammates with a room code, track per-person budgets live over WebSockets, and lock checkout when ready.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className={`inline-flex items-center gap-1.5 font-medium ${wsConnected ? 'text-emerald-600' : 'text-zinc-500'}`}>
            <Radio className="w-3.5 h-3.5" />
            {wsConnected ? 'WebSocket Sync Live' : 'HTTP Sync Ready'}
          </span>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Left Sidebar: Join, Create & Room Switcher */}
        <div className="lg:col-span-4 space-y-5">
          <form onSubmit={handleJoinRoom} className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3 text-xs">
            <h2 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">Join with Invite Code</h2>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                placeholder="e.g. FEAST26"
                data-testid="group-invite-input"
                className="flex-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono font-bold"
              />
              <button type="submit" className="px-4 py-2 bg-orange-600 text-white rounded-lg font-semibold">
                Join
              </button>
            </div>
          </form>

          <form onSubmit={handleCreateRoom} className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3 text-xs">
            <h2 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">Start a New Group Feast</h2>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Room title"
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
            />
            <select
              value={newRestId}
              onChange={(e) => setNewRestId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-zinc-500">Your Budget (₹)</label>
                <input
                  type="number"
                  min={100}
                  value={newBudget}
                  onChange={(e) => setNewBudget(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-500">Deadline (mins)</label>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={deadlineMins}
                  onChange={(e) => setDeadlineMins(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 bg-zinc-900 dark:bg-orange-600 text-white rounded-lg font-semibold">
              Create Group Room
            </button>
          </form>

          <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2.5 text-xs">
            <h3 className="font-bold text-sm">Active Rooms</h3>
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGroup(g)}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  activeGroup?.id === g.id
                    ? 'border-orange-600 bg-orange-50/50 dark:bg-orange-950/20'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex justify-between font-semibold">
                  <span>{g.title}</span>
                  <span className="font-mono text-orange-600">{g.inviteCode}</span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {g.restaurantName} · {g.members.length} member(s) · ₹{g.totalAmount}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Right Main Room Workspace */}
        <div className="lg:col-span-8 space-y-6">
          {!activeGroup ? (
            <div className="p-12 text-center border border-dashed border-zinc-300 dark:border-zinc-800 rounded-2xl text-xs text-zinc-500">
              Select or create a Group Feast room to start collaborating.
            </div>
          ) : (
            <>
              <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-orange-600">Code: {activeGroup.inviteCode}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(activeGroup.inviteCode).catch(() => {});
                          onNotify('info', `Copied invite code ${activeGroup.inviteCode}`);
                        }}
                        className="text-zinc-500 hover:text-zinc-800"
                        title="Copy invite code"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <span>·</span>
                      <span className={activeGroup.status === 'finalized' ? 'text-emerald-600 font-semibold' : 'text-zinc-500'}>
                        {activeGroup.status === 'finalized' ? 'Finalized & Locked' : 'Open for Collaboration'}
                      </span>
                    </div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">{activeGroup.title}</h2>
                    <p className="text-xs text-zinc-500">
                      Kitchen: {activeGroup.restaurantName} · Organizer: {activeGroup.organizerName} ·{' '}
                      <Clock className="w-3 h-3 inline mr-0.5" />
                      Deadline: {new Date(activeGroup.deadlineAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>

                  <div className="text-right tabular-nums">
                    <p className="text-xs text-zinc-500">Group Bag Subtotal</p>
                    <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">₹{activeGroup.totalAmount}</p>
                  </div>
                </div>

                {/* Member Budget & Split Matrix */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <h3 className="font-bold text-zinc-900 dark:text-zinc-100">Member Split & Budget Tracker</h3>
                    {user && activeGroup.status === 'open' && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-zinc-500">My Limit ₹</span>
                        <input
                          type="number"
                          value={myBudget}
                          onChange={(e) => setMyBudget(Number(e.target.value))}
                          className="w-20 px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                        />
                        <button
                          type="button"
                          onClick={handleUpdateBudget}
                          className="px-2.5 py-1 rounded bg-zinc-900 dark:bg-zinc-800 text-white font-medium"
                        >
                          Set
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    {activeGroup.memberSplits.map((ms) => {
                      const pct = Math.min(100, Math.round((ms.subtotal / Math.max(1, ms.budgetLimit)) * 100));
                      return (
                        <div key={ms.userId} className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-[#FAF7F2] dark:bg-zinc-950 space-y-1.5">
                          <div className="flex justify-between font-semibold">
                            <span>{ms.name}</span>
                            <span className={`tabular-nums ${ms.overBudget ? 'text-red-600' : 'text-zinc-900 dark:text-zinc-100'}`}>
                              ₹{ms.subtotal} / ₹{ms.budgetLimit}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${ms.overBudget ? 'bg-red-600' : 'bg-orange-600'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Shared Items */}
                <div className="space-y-2 text-xs">
                  <h3 className="font-bold text-zinc-900 dark:text-zinc-100">Shared Dishes ({activeGroup.items.length})</h3>
                  {activeGroup.items.length === 0 ? (
                    <p className="text-zinc-500 py-2">No dishes added yet. Pick items from the kitchen menu below.</p>
                  ) : (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                      {activeGroup.items.map((it) => (
                        <div key={it.id} className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900">
                          <div>
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {it.quantity}× {it.itemName}
                            </p>
                            <p className="text-[11px] text-zinc-500">Added by {it.memberName}</p>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="font-bold">₹{it.lineTotal}</span>
                            {activeGroup.status === 'open' &&
                              user &&
                              (user.id === it.memberUserId || user.id === activeGroup.organizerUserId) && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveGroupItem(it.id)}
                                  className="text-zinc-400 hover:text-red-600"
                                  aria-label="Remove group item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Organizer Lock & Checkout */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  {activeGroup.status === 'finalized' ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600">
                      <CheckCircle2 className="w-4 h-4" />
                      Order finalized ({activeGroup.finalizedOrderId}). Ready in Order Tracking!
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFinalizeGroup}
                      data-testid="group-finalize-btn"
                      className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Organizer Finalize & Lock Group Order
                    </button>
                  )}
                </div>
              </div>

              {/* Kitchen Menu Picker */}
              {activeGroup.status === 'open' && (
                <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
                  <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                    Add Dishes from {activeGroup.restaurantName}
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    {kitchenMenu.map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{item.name}</p>
                          <p className="text-[11px] text-zinc-500 tabular-nums">
                            ₹{item.price} · {item.isVeg ? 'Veg' : 'Non-Veg'} · {item.calories} kcal
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddGroupItem(item.id)}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
