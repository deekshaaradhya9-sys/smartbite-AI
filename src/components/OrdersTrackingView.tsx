import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  Bike,
  RefreshCw,
  Star,
  MessageSquareWarning,
  RotateCcw,
  QrCode,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { Order, OrderStatus, PredictiveEta, UserProfile } from '../types/index.ts';

const ORDER_STAGES: Array<{ key: OrderStatus; label: string }> = [
  { key: 'order_placed', label: 'Order Placed' },
  { key: 'restaurant_accepted', label: 'Restaurant Accepted' },
  { key: 'food_preparation', label: 'Food Preparation' },
  { key: 'ready_for_pickup', label: 'Ready for Pickup' },
  { key: 'delivery_partner_assigned', label: 'Delivery Partner Assigned' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

interface OrdersTrackingViewProps {
  user: UserProfile | null;
  selectedOrderId: string | null;
  onSelectOrderId: (id: string | null) => void;
  onOpenPassport: (id: string) => void;
  onRequireAuth: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function OrdersTrackingView({
  user,
  selectedOrderId,
  onSelectOrderId,
  onOpenPassport,
  onRequireAuth,
  onNotify,
}: OrdersTrackingViewProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [predictiveEta, setPredictiveEta] = useState<PredictiveEta | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [complaintSubject, setComplaintSubject] = useState('');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [showComplaintForm, setShowComplaintForm] = useState(false);

  const loadOrders = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ orders: Order[] }>('/api/orders');
      setOrders(res.orders);
      if (!selectedOrderId && res.orders.length > 0) {
        onSelectOrderId(res.orders[0].id);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to fetch orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    if (!user) return;
    const timer = setInterval(() => {
      apiRequest<{ orders: Order[] }>('/api/orders')
        .then((res) => setOrders(res.orders))
        .catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [user]);

  const activeOrder = orders.find((o) => o.id === selectedOrderId) || orders[0] || null;

  useEffect(() => {
    if (!user || !activeOrder) {
      setPredictiveEta(null);
      return;
    }
    apiRequest<{ eta: PredictiveEta }>(`/api/orders/${activeOrder.id}/predictive-eta`)
      .then((res) => setPredictiveEta(res.eta))
      .catch(() => setPredictiveEta(null));
  }, [activeOrder?.id, activeOrder?.status, user?.id]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Order History & Live Tracking</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Sign in to view your active 8-stage delivery progress, predictive ETA intelligence, Freshness Passports, and handover verification codes.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 bg-orange-600 text-white text-sm font-semibold rounded-lg"
        >
          Sign In to View Orders
        </button>
      </div>
    );
  }

  const stageIndex = activeOrder
    ? ORDER_STAGES.findIndex((s) => s.key === activeOrder.status)
    : 0;
  const routeProgress = activeOrder?.status === 'cancelled'
    ? 0
    : Math.max(0.08, (Math.max(0, stageIndex) + 1) / ORDER_STAGES.length);

  const handleRefund = async (orderId: string) => {
    try {
      await apiRequest(`/api/payments/${orderId}/refund`, { method: 'POST' });
      onNotify('info', `Refund initiated for ${orderId}`);
      loadOrders();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Refund failed.');
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: activeOrder.restaurantId,
          orderId: activeOrder.id,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      setReviewComment('');
      onNotify('success', 'Thank you! Your verified review has been published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to submit review.');
    }
  };

  const handleComplaintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          orderId: activeOrder?.id ?? null,
          subject: complaintSubject,
          description: complaintDesc,
        }),
      });
      setComplaintSubject('');
      setComplaintDesc('');
      setShowComplaintForm(false);
      onNotify('success', 'Support ticket logged. Admin team will review shortly.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to file complaint.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Orders & Predictive Tracking</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Real-time 8-stage kitchen timeline, predictive ETA intelligence, and QR handover security
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          disabled={loading}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No orders placed yet.</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Explore kitchens in Discover to place your first order.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Order List */}
          <div className="lg:col-span-4 space-y-3">
            {orders.map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => onSelectOrderId(ord.id)}
                data-testid={`order-list-item-${ord.id}`}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  activeOrder?.id === ord.id
                    ? 'border-orange-600 bg-orange-50/50 dark:bg-orange-950/20'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">{ord.id}</span>
                  <span className="font-semibold text-orange-600 capitalize">
                    {ord.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                  {ord.restaurantName}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                  {ord.items.length} item(s) · ₹{ord.totalAmount} · Payment: {ord.paymentStatus}
                </p>
              </button>
            ))}
          </div>

          {/* Active Order Tracking Details */}
          {activeOrder && (
            <div className="lg:col-span-8 space-y-6">
              <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                      <span>{activeOrder.id}</span>
                      <span>·</span>
                      <span>{new Date(activeOrder.createdAt).toLocaleString()}</span>
                    </div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                      {activeOrder.restaurantName}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenPassport(activeOrder.id)}
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:border-orange-500"
                    >
                      <QrCode className="w-3.5 h-3.5 text-orange-600" />
                      Order Passport QR
                    </button>
                    <div className="text-right">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">Arrival Estimate</span>
                      <p className="text-lg font-bold text-orange-600 tabular-nums flex items-center justify-end gap-1">
                        <Clock className="w-4 h-4" />
                        {activeOrder.status === 'delivered' ? 'Delivered' : `${activeOrder.estimatedMins} mins`}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Predictive Delivery Intelligence Card */}
                {predictiveEta && activeOrder.status !== 'cancelled' && activeOrder.status !== 'delivered' && (
                  <div className="p-4 rounded-xl border border-orange-200 dark:border-orange-900/50 bg-[#FAF7F2] dark:bg-zinc-950 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                        Predictive Delivery Intelligence (Estimate)
                      </span>
                      <span
                        className={`font-semibold uppercase text-[11px] ${
                          predictiveEta.delayRisk === 'elevated'
                            ? 'text-red-600'
                            : predictiveEta.delayRisk === 'moderate'
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        Delay Risk: {predictiveEta.delayRisk}
                      </span>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-3 pt-1 tabular-nums">
                      <div>
                        <span className="text-zinc-500">Prep Estimate</span>
                        <p className="font-bold text-zinc-900 dark:text-zinc-100">~{predictiveEta.prepMins} mins</p>
                      </div>
                      <div>
                        <span className="text-zinc-500">Courier Pickup Window</span>
                        <p className="font-bold text-zinc-900 dark:text-zinc-100">{predictiveEta.pickupWindowMins}</p>
                      </div>
                      <div>
                        <span className="text-zinc-500">Predicted Dropoff Window</span>
                        <p className="font-bold text-orange-600">{predictiveEta.deliveryWindowMins}</p>
                      </div>
                    </div>
                    {predictiveEta.delayWarning && (
                      <p className="text-amber-700 dark:text-amber-300 flex items-center gap-1.5 pt-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {predictiveEta.delayWarning}
                      </p>
                    )}
                    <ul className="text-[11px] text-zinc-500 space-y-0.5 pt-1">
                      {predictiveEta.factors.map((f, idx) => (
                        <li key={idx}>· {f}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Handover Verification Code Banner */}
                {activeOrder.handoverCode && activeOrder.status !== 'cancelled' && (
                  <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-orange-600" />
                      <div>
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          Delivery Handover Verification Code
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Share this code with your courier at the door to verify safe handover.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700">
                        {activeOrder.handoverCode}
                      </span>
                      {activeOrder.handoverVerified && (
                        <span className="text-emerald-600 font-semibold">Verified ✓</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Simulated Route & GPS Tracking Mode */}
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-orange-600" />
                      Simulated Delivery Route Map
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      Simulated GPS Tracking Mode (Google Maps disabled)
                    </span>
                  </div>

                  <div className="w-full h-40 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 relative overflow-hidden">
                    <svg viewBox="0 0 600 160" className="w-full h-full">
                      <g stroke="currentColor" className="text-zinc-200 dark:text-zinc-800" strokeWidth="1">
                        <line x1="0" y1="40" x2="600" y2="40" />
                        <line x1="0" y1="80" x2="600" y2="80" />
                        <line x1="0" y1="120" x2="600" y2="120" />
                        <line x1="120" y1="0" x2="120" y2="160" />
                        <line x1="280" y1="0" x2="280" y2="160" />
                        <line x1="440" y1="0" x2="440" y2="160" />
                      </g>
                      <path
                        d="M 70 115 C 180 115, 220 50, 340 65 S 470 95, 530 48"
                        fill="none"
                        stroke="currentColor"
                        className="text-zinc-300 dark:text-zinc-700"
                        strokeWidth="4"
                        strokeDasharray="6 6"
                      />
                      <path
                        d="M 70 115 C 180 115, 220 50, 340 65 S 470 95, 530 48"
                        fill="none"
                        stroke="#EA580C"
                        strokeWidth="4"
                        pathLength={100}
                        strokeDasharray={`${Math.round(routeProgress * 100)} 100`}
                      />
                      <circle cx="70" cy="115" r="8" fill="#18181B" />
                      <text x="70" y="138" textAnchor="middle" className="fill-zinc-600 dark:fill-zinc-400 text-[10px] font-medium">
                        Kitchen
                      </text>
                      <circle
                        cx={70 + (530 - 70) * routeProgress}
                        cy={115 - 67 * routeProgress}
                        r="9"
                        fill="#EA580C"
                      />
                      <circle cx="530" cy="48" r="8" fill="#16A34A" />
                      <text x="530" y="32" textAnchor="middle" className="fill-zinc-600 dark:fill-zinc-400 text-[10px] font-medium">
                        Dropoff ({activeOrder.deliveryAddress.label})
                      </text>
                    </svg>
                  </div>

                  {activeOrder.deliveryPartnerName && (
                    <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 pt-1">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Bike className="w-4 h-4 text-orange-600" />
                        Courier: {activeOrder.deliveryPartnerName}
                      </span>
                      <span className="font-mono">{activeOrder.deliveryPartnerPhone}</span>
                    </div>
                  )}
                </div>

                {/* 8-Stage Timeline */}
                {activeOrder.status === 'cancelled' ? (
                  <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    Order cancelled. Payment status: {activeOrder.paymentStatus}.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" data-testid="tracking-timeline">
                    {ORDER_STAGES.map((stage, idx) => {
                      const done = idx <= stageIndex;
                      const current = idx === stageIndex;
                      return (
                        <div
                          key={stage.key}
                          className={`p-3 rounded-xl border text-xs ${
                            current
                              ? 'border-orange-600 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-200 font-semibold'
                              : done
                              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-400'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <CheckCircle2 className={`w-3.5 h-3.5 ${done ? 'opacity-100' : 'opacity-30'}`} />
                            <span className="tabular-nums">0{idx + 1}</span>
                          </div>
                          <p>{stage.label}</p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Order Items & Financial Summary */}
                <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 grid sm:grid-cols-2 gap-6 text-xs">
                  <div className="space-y-2">
                    <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">Items Ordered</h4>
                    {activeOrder.items.map((it, i) => (
                      <div key={i} className="flex justify-between text-zinc-600 dark:text-zinc-400 tabular-nums">
                        <span>
                          {it.quantity}× {it.name}
                        </span>
                        <span>₹{it.lineTotal}</span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5 tabular-nums">
                    <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">Payment Summary</h4>
                    <div className="flex justify-between text-zinc-500">
                      <span>Subtotal + Delivery + Tax</span>
                      <span>₹{activeOrder.subtotal + activeOrder.deliveryFee + activeOrder.tax}</span>
                    </div>
                    {activeOrder.discount > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>Discount ({activeOrder.couponCode})</span>
                        <span>-₹{activeOrder.discount}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-sm text-zinc-900 dark:text-zinc-100 pt-1">
                      <span>Total ({activeOrder.paymentMethod.toUpperCase()} · {activeOrder.paymentStatus})</span>
                      <span>₹{activeOrder.totalAmount}</span>
                    </div>
                  </div>
                </div>

                {/* Post-Order Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {activeOrder.status !== 'cancelled' && activeOrder.status !== 'delivered' && (
                    <button
                      type="button"
                      onClick={() => handleRefund(activeOrder.id)}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Cancel & Request Refund
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowComplaintForm((v) => !v)}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5"
                  >
                    <MessageSquareWarning className="w-3.5 h-3.5" />
                    Report an Issue
                  </button>
                </div>

                {showComplaintForm && (
                  <form onSubmit={handleComplaintSubmit} className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 space-y-3">
                    <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Submit Support Ticket</h4>
                    <input
                      type="text"
                      required
                      value={complaintSubject}
                      onChange={(e) => setComplaintSubject(e.target.value)}
                      placeholder="Issue summary (e.g., Missing chutney)"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    />
                    <textarea
                      required
                      value={complaintDesc}
                      onChange={(e) => setComplaintDesc(e.target.value)}
                      placeholder="Describe the issue..."
                      rows={2}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    />
                    <button type="submit" className="px-4 py-2 bg-zinc-900 dark:bg-orange-600 text-white text-xs font-semibold rounded-lg">
                      Submit Ticket
                    </button>
                  </form>
                )}

                {/* Rate Kitchen */}
                <form onSubmit={handleReviewSubmit} className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-orange-500" />
                    Rate {activeOrder.restaurantName}
                  </h4>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    >
                      <option value={5}>5 ★ Excellent</option>
                      <option value={4}>4 ★ Good</option>
                      <option value={3}>3 ★ Okay</option>
                      <option value={2}>2 ★ Poor</option>
                      <option value={1}>1 ★ Bad</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share feedback on food quality & packaging..."
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    />
                    <button type="submit" className="px-4 py-2 bg-orange-600 text-white text-xs font-semibold rounded-lg">
                      Post Review
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
