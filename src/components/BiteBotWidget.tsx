import { useState } from 'react';
import {
  Bot,
  X,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Plus,
  Check,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { apiRequest } from '../services/api.ts';
import type { BiteBotResponse, LanguageCode, MenuItem } from '../types/index.ts';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  recommendedItems?: MenuItem[];
  suggestedAction?: BiteBotResponse['suggestedAction'];
  suggestedQuery?: string;
  toolTrace?: string[];
}

interface BiteBotWidgetProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  menuItems: MenuItem[];
  onAddItemToCart: (item: MenuItem) => void;
  onApplyVegFilter: () => void;
  onApplySearch: (q: string) => void;
  onNavigateOrders: () => void;
  onNavigateGroupFeast: () => void;
}

export function BiteBotWidget({
  language,
  onLanguageChange,
  menuItems,
  onAddItemToCart,
  onApplyVegFilter,
  onApplySearch,
  onNavigateOrders,
  onNavigateGroupFeast,
}: BiteBotWidgetProps) {
  const t = TRANSLATIONS[language];
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [includeHistory, setIncludeHistory] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [pendingVoiceTranscript, setPendingVoiceTranscript] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: t.biteBotGreeting,
    },
  ]);

  const speakText = (text: string) => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    setInput('');
    setPendingVoiceTranscript('');
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);

    const lower = trimmed.toLowerCase();
    if (lower.includes('track my order') || lower.includes('order status')) {
      const reply = 'Opening your live order tracking view now.';
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: reply, suggestedAction: 'track_order', toolTrace: ['nav:orders'] },
      ]);
      speakText(reply);
      onNavigateOrders();
      return;
    }
    if (lower.includes('group feast') || lower.includes('group order')) {
      const reply = 'Opening your real-time Group Feast collaborative room now.';
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: reply, suggestedAction: 'open_group_feast', toolTrace: ['nav:group_feast'] },
      ]);
      speakText(reply);
      onNavigateGroupFeast();
      return;
    }
    if (lower.includes('show vegetarian')) {
      onApplyVegFilter();
    }

    setLoading(true);
    try {
      const res = await apiRequest<BiteBotResponse>('/api/ai/bitebot', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          language,
          includeOrderHistory: includeHistory,
        }),
      });
      const recs = menuItems.filter((m) => res.recommendedItemIds.includes(m.id));
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          recommendedItems: recs,
          suggestedAction: res.suggestedAction,
          suggestedQuery: res.suggestedQuery,
          toolTrace: res.toolTrace,
        },
      ]);
      speakText(res.reply);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'BiteBot could not reach Gemini API.';
      setMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${errMsg}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceCapture = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Speech recognition is unavailable in this browser. Use the text box below as a full fallback.',
        },
      ]);
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    setListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setPendingVoiceTranscript(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Microphone unavailable or blocked. Please type your request below.' },
      ]);
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          data-testid="bitebot-fab"
          className="px-4 py-3 rounded-full bg-[#141416] dark:bg-orange-600 text-white shadow-lg hover:scale-[1.03] transition-transform flex items-center gap-2 text-sm font-semibold"
        >
          <Bot className="w-5 h-5 text-orange-400 dark:text-white" />
          <span>BiteBot 2.0</span>
        </button>
      ) : (
        <div
          className="w-[360px] sm:w-[400px] max-h-[82vh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="BiteBot AI Food Assistant"
        >
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-[#141416] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-orange-500" />
              <div>
                <h3 className="text-sm font-bold leading-tight">BiteBot 2.0</h3>
                <p className="text-[11px] text-zinc-400">Grounded in live menus · Multilingual Voice</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={language}
                onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
                aria-label="BiteBot language"
                className="bg-zinc-800 text-white text-[11px] px-2 py-1 rounded border border-zinc-700"
              >
                <option value="en">EN</option>
                <option value="kn">KN</option>
                <option value="hi">HI</option>
              </select>
              <button
                type="button"
                onClick={() => setTtsEnabled((v) => !v)}
                className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300"
                aria-label="Toggle voice response playback"
                title="Read responses aloud"
              >
                {ttsEnabled ? <Volume2 className="w-4 h-4 text-orange-400" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300"
                aria-label="Close BiteBot"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-4 py-2 border-b border-zinc-100 dark:border-zinc-800 bg-[#FAF7F2] dark:bg-zinc-950 flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHistory}
                onChange={(e) => setIncludeHistory(e.target.checked)}
                className="accent-orange-600"
              />
              Personalize using my order history
            </label>
            <button
              type="button"
              onClick={() => sendMessage('I want vegetarian food under ₹200')}
              className="text-orange-600 font-medium underline"
            >
              Try: Veg &lt; ₹200
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[260px]">
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-orange-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {msg.text}
                </div>

                {msg.toolTrace && msg.toolTrace.length > 0 && (
                  <p className="mt-1 text-[10px] font-mono text-zinc-400">
                    Trace: {msg.toolTrace.join(' · ')}
                  </p>
                )}

                {msg.recommendedItems && msg.recommendedItems.length > 0 && (
                  <div className="mt-2 space-y-2 w-full">
                    {msg.recommendedItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{item.name}</p>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {item.restaurantName} · ₹{item.price} · {item.isVeg ? 'Veg' : 'Non-Veg'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddItemToCart(item)}
                          className="px-2.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {msg.suggestedQuery && (
                  <button
                    type="button"
                    onClick={() => onApplySearch(msg.suggestedQuery!)}
                    className="mt-1.5 text-[11px] text-orange-600 font-semibold underline"
                  >
                    Filter menu by "{msg.suggestedQuery}"
                  </button>
                )}
              </div>
            ))}
            {loading && <p className="text-xs text-zinc-400">BiteBot is analyzing live kitchen catalogs...</p>}
          </div>

          {listening && (
            <div className="px-4 py-2 bg-red-50 dark:bg-red-950/30 border-t border-red-200 dark:border-red-900 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-voice-pulse" />
              Listening in {language === 'kn' ? 'Kannada' : language === 'hi' ? 'Hindi' : 'English'}...
            </div>
          )}

          {pendingVoiceTranscript && (
            <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-t border-amber-200 dark:border-amber-900 text-xs space-y-2">
              <p className="text-amber-900 dark:text-amber-200">
                Recognized speech: <strong>"{pendingVoiceTranscript}"</strong>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => sendMessage(pendingVoiceTranscript)}
                  className="px-3 py-1 bg-orange-600 text-white rounded font-semibold flex items-center gap-1"
                >
                  <Check className="w-3 h-3" /> Confirm & Send
                </button>
                <button
                  type="button"
                  onClick={() => setPendingVoiceTranscript('')}
                  className="px-3 py-1 border border-zinc-300 dark:border-zinc-700 rounded"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={handleVoiceCapture}
              className={`p-2 rounded-lg border transition-colors ${
                listening
                  ? 'bg-red-600 border-red-600 text-white animate-voice-pulse'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
              aria-label="Speak voice command"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              data-testid="bitebot-input"
              placeholder={t.biteBotPlaceholder}
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              data-testid="bitebot-send"
              className="p-2 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
