import React, { useState } from 'react';
import {
  Camera,
  ChefHat,
  Mic,
  Plus,
  Sparkles,
  Store,
  X,
  AlertCircle,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type {
  CartItemInput,
  LanguageCode,
  MenuItem,
  PantryAnalysisResponse,
} from '../types/index.ts';

interface SmartPantryViewProps {
  language: LanguageCode;
  menuItems: MenuItem[];
  onAddToCart: (item: CartItemInput, itemDetails: MenuItem) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function SmartPantryView({
  language,
  menuItems,
  onAddToCart,
  onNotify,
}: SmartPantryViewProps) {
  const [ingredientInput, setIngredientInput] = useState('');
  const [ingredients, setIngredients] = useState<string[]>(['paneer', 'tomato', 'rice']);
  const [budget, setBudget] = useState(300);
  const [vegOnly, setVegOnly] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<PantryAnalysisResponse | null>(null);

  const addIngredientTag = (raw: string) => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return;
    const parts = clean.split(',').map((s) => s.trim()).filter(Boolean);
    setIngredients((prev) => Array.from(new Set([...prev, ...parts])).slice(0, 20));
    setIngredientInput('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      onNotify('error', 'Only JPEG, PNG, or WebP pantry photos are accepted.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify('error', 'Image must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreview(reader.result);
        onNotify('info', 'Pantry photo staged. Click Analyze Pantry to detect ingredients.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVoiceIngredients = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      onNotify('info', 'Browser speech input unavailable; type comma-separated ingredients instead.');
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    };
    recognition.lang = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        addIngredientTag(transcript.replace(/\band\b/gi, ','));
        onNotify('success', `Added voice ingredients: "${transcript}"`);
      }
    };
    recognition.onerror = () => onNotify('error', 'Microphone access blocked.');
    recognition.start();
  };

  const handleAnalyze = async () => {
    if (ingredients.length === 0 && !imagePreview) {
      onNotify('error', 'Add at least one ingredient or upload a pantry photo.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await apiRequest<PantryAnalysisResponse>('/api/ai/pantry', {
        method: 'POST',
        body: JSON.stringify({
          ingredients,
          imageDataUrl: imagePreview || undefined,
          budget,
          vegOnly,
        }),
      });
      setResult(res);
      if (res.detectedIngredients.length > 0) {
        setIngredients(res.detectedIngredients);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Smart Pantry analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
          <ChefHat className="w-3.5 h-3.5" /> Multimodal Kitchen Intelligence
        </p>
        <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
          Smart Pantry AI — Cook at Home or Order Ready Kitchen Matches
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
          Enter ingredients by text, voice, or upload a fridge photo (JPEG/PNG/WebP ≤ 2MB). Confirm detected items, then compare home recipes with live partner dishes.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Input Console */}
        <div className="lg:col-span-5 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Add Ingredients (Text or Voice)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={ingredientInput}
                onChange={(e) => setIngredientInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addIngredientTag(ingredientInput);
                  }
                }}
                placeholder="e.g. paneer, tomato, garlic..."
                data-testid="pantry-ingredient-input"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
              <button
                type="button"
                onClick={() => addIngredientTag(ingredientInput)}
                className="px-3 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-800 text-white text-xs font-semibold"
              >
                Add
              </button>
              <button
                type="button"
                onClick={handleVoiceIngredients}
                className="p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                title="Speak ingredients"
              >
                <Mic className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Ingredient Confirmation Chips */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-zinc-500">Confirmed Pantry Tags ({ingredients.length})</p>
            <div className="flex flex-wrap gap-1.5">
              {ingredients.map((ing) => (
                <span
                  key={ing}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 text-xs font-medium text-orange-900 dark:text-orange-200"
                >
                  {ing}
                  <button
                    type="button"
                    onClick={() => setIngredients((prev) => prev.filter((x) => x !== ing))}
                    aria-label={`Remove ${ing}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Photo Upload */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Optional Fridge / Pantry Photo (JPEG, PNG, WebP)
            </label>
            <label className="flex items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-orange-500 cursor-pointer text-xs text-zinc-600 dark:text-zinc-400">
              <Camera className="w-4 h-4 text-orange-600" />
              <span>{imagePreview ? 'Replace uploaded photo' : 'Upload pantry image (max 2MB)'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} className="hidden" />
            </label>
            {imagePreview && (
              <div className="relative">
                <img src={imagePreview} alt="Pantry preview" className="w-full h-36 object-cover rounded-xl border border-zinc-200 dark:border-zinc-800" />
                <button
                  type="button"
                  onClick={() => setImagePreview(null)}
                  className="absolute top-2 right-2 p-1 rounded-full bg-black/70 text-white"
                  aria-label="Remove uploaded image"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Order Budget (₹)</label>
              <input
                type="number"
                min={100}
                max={1500}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
            </div>
            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={vegOnly}
                onChange={(e) => setVegOnly(e.target.checked)}
                className="accent-emerald-600"
              />
              Pure Veg matches only
            </label>
          </div>

          <button
            type="button"
            disabled={analyzing}
            onClick={handleAnalyze}
            data-testid="pantry-analyze-btn"
            className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {analyzing ? 'Analyzing Pantry & Menus...' : 'Analyze Pantry & Find Dishes'}
          </button>
        </div>

        {/* Output Panel */}
        <div className="lg:col-span-7 space-y-6">
          {!result ? (
            <div className="p-10 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center space-y-2">
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Smart Pantry AI compares home-cooking options vs. ready partner kitchens
              </p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Click "Analyze Pantry & Find Dishes" to generate quick home recipes plus grounded SmartBite dishes and budget alternatives.
              </p>
            </div>
          ) : (
            <>
              {/* Home Recipes */}
              <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <ChefHat className="w-4 h-4 text-orange-600" />
                  Option A · Cook at Home Recipes
                </h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  {result.homeRecipes.map((rec, i) => (
                    <div key={i} className="p-4 rounded-xl bg-[#FAF7F2] dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{rec.title}</h3>
                        <span className="font-mono text-[11px] text-orange-600 shrink-0">{rec.prepMins}m</span>
                      </div>
                      <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">{rec.stepsSummary}</p>
                      {rec.missingIngredients.length > 0 && (
                        <p className="text-[11px] text-zinc-500">
                          <strong>Optional add-ins:</strong> {rec.missingIngredients.join(', ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Restaurant Matches */}
              <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Store className="w-4 h-4 text-orange-600" />
                  Option B · Ready-to-Order Partner Kitchen Dishes
                </h2>
                <div className="space-y-3">
                  {result.restaurantMatches.map((m) => {
                    const dish = menuItems.find((item) => item.id === m.menuItemId);
                    const altDish = m.budgetAlternativeId
                      ? menuItems.find((item) => item.id === m.budgetAlternativeId)
                      : undefined;
                    if (!dish) return null;
                    return (
                      <div
                        key={dish.id}
                        className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-[#FAF7F2] dark:bg-zinc-950 space-y-2.5 text-xs"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                              {dish.name} <span className="font-normal text-zinc-500">· {dish.restaurantName}</span>
                            </p>
                            <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">{m.matchReason}</p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-bold text-sm tabular-nums">₹{dish.price}</span>
                            <button
                              type="button"
                              onClick={() =>
                                onAddToCart({ menuItemId: dish.id, quantity: 1, selectedCustomizations: [] }, dish)
                              }
                              className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Order
                            </button>
                          </div>
                        </div>

                        {altDish && altDish.id !== dish.id && (
                          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                            <span>
                              Budget swap: <strong>{altDish.name}</strong> (₹{altDish.price})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onAddToCart(
                                  { menuItemId: altDish.id, quantity: 1, selectedCustomizations: [] },
                                  altDish
                                )
                              }
                              className="underline font-semibold"
                            >
                              Add Budget Pick
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {result.missingSuggestions.length > 0 && (
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-orange-600" />
                    Suggested pantry essentials: {result.missingSuggestions.join(', ')}
                  </p>
                )}
                <p className="text-[11px] text-zinc-400">{result.disclaimer}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
