import { useEffect, useState } from 'react';
import {
  X,
  Minus,
  Plus,
  Trash2,
  CreditCard,
  Smartphone,
  Banknote,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type {
  CartItemInput,
  DeliveryAddress,
  OrderQuote,
  PaymentMethod,
  UserProfile,
} from '../types/index.ts';

interface CartCheckoutDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItemInput[];
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveItem: (index: number) => void;
  onClearCart: () => void;
  user: UserProfile | null;
  addresses: DeliveryAddress[];
  selectedLocation: string;
  onRequireAuth: () => void;
  onOrderCompleted: (orderId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function CartCheckoutDrawer({
  isOpen,
  onClose,
  cart,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  user,
  addresses,
  selectedLocation,
  onRequireAuth,
  onOrderCompleted,
  onNotify,
}: CartCheckoutDrawerProps) {
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [step, setStep] = useState<'cart' | 'checkout' | 'payment_result'>('cart');

  const [selectedAddressId, setSelectedAddressId] = useState<string>('custom');
  const [customAddressLine, setCustomAddressLine] = useState('12th Main Road, ' + selectedLocation);
  const [customPincode, setCustomPincode] = useState('560038');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [simulatePayFailure, setSimulatePayFailure] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentResult, setPaymentResult] = useState<{
    success: boolean;
    orderId: string;
    txRef: string;
    amount: number;
    mode: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || cart.length === 0) {
      setQuote(null);
      setQuoteError('');
      return;
    }
    let cancelled = false;
    apiRequest<OrderQuote>('/api/orders/quote', {
      method: 'POST',
      body: JSON.stringify({ items: cart, couponCode: appliedCoupon }),
    })
      .then((q) => {
        if (!cancelled) {
          setQuote(q);
          setQuoteError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuoteError(err instanceof Error ? err.message : 'Unable to calculate server quote.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, cart, appliedCoupon]);

  useEffect(() => {
    const def = addresses.find((a) => a.isDefault) || addresses[0];
    if (def) setSelectedAddressId(def.id);
  }, [addresses]);

  if (!isOpen) return null;

  const handlePlaceOrderAndPay = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      const chosenAddr = addresses.find((a) => a.id === selectedAddressId);
      const deliveryAddress = chosenAddr
        ? {
            label: chosenAddr.label,
            addressLine: chosenAddr.addressLine,
            city: chosenAddr.city,
            pincode: chosenAddr.pincode,
            lat: chosenAddr.lat,
            lng: chosenAddr.lng,
          }
        : {
            label: 'Selected Pin',
            addressLine: customAddressLine,
            city: 'Bengaluru',
            pincode: customPincode,
            lat: 12.9716,
            lng: 77.6408,
          };

      const idempotencyKey = `web_${user.id}_${Date.now()}`;
      const orderRes = await apiRequest<{
        order: { id: string; totalAmount: number; paymentMethod: string };
        paymentIntent: {
          mode: string;
          orderId: string;
          transactionRef: string;
          amount: number;
          demoSignature: string;
        };
      }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart,
          couponCode: appliedCoupon,
          paymentMethod,
          deliveryAddress,
          specialInstructions,
          idempotencyKey,
        }),
      });

      if (paymentMethod === 'cod') {
        onClearCart();
        setPaymentResult({
          success: true,
          orderId: orderRes.order.id,
          txRef: 'COD_PENDING_COLLECTION',
          amount: orderRes.order.totalAmount,
          mode: 'cash_on_delivery',
          message: 'Order confirmed for Cash on Delivery.',
        });
        setStep('payment_result');
        onNotify('success', `Order ${orderRes.order.id} placed!`);
        return;
      }

      // Server-side HMAC signature verification (Demo Payment Mode / Razorpay Test Mode)
      try {
        const verifyRes = await apiRequest<{ verified: boolean; mode: string }>('/api/payments/verify-demo', {
          method: 'POST',
          body: JSON.stringify({
            orderId: orderRes.order.id,
            transactionRef: orderRes.paymentIntent.transactionRef,
            signature: orderRes.paymentIntent.demoSignature,
            simulateFailure: simulatePayFailure,
          }),
        });
        onClearCart();
        setPaymentResult({
          success: verifyRes.verified,
          orderId: orderRes.order.id,
          txRef: orderRes.paymentIntent.transactionRef,
          amount: orderRes.order.totalAmount,
          mode: verifyRes.mode,
          message:
            verifyRes.mode === 'demo'
              ? 'Demo Mode Payment Verified (No real money charged).'
              : 'Razorpay Test Mode signature verified.',
        });
        setStep('payment_result');
        onNotify('success', `Order ${orderRes.order.id} confirmed!`);
      } catch (payErr) {
        onClearCart();
        setPaymentResult({
          success: false,
          orderId: orderRes.order.id,
          txRef: orderRes.paymentIntent.transactionRef,
          amount: orderRes.order.totalAmount,
          mode: orderRes.paymentIntent.mode,
          message: payErr instanceof Error ? payErr.message : 'Payment verification failed.',
        });
        setStep('payment_result');
        onNotify('error', 'Simulated payment failed; order marked unpaid.');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Order failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end" role="dialog" aria-modal="true" aria-label="Cart and checkout drawer">
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 h-full flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-lg text-zinc-900 dark:text-zinc-100">
              {step === 'cart' && 'Your Order Bag'}
              {step === 'checkout' && 'Checkout & Payment'}
              {step === 'payment_result' && 'Order Status'}
            </h2>
            {quote && step !== 'payment_result' && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">From {quote.restaurantName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setStep('cart');
              onClose();
            }}
            data-testid="cart-close-btn"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {step === 'payment_result' && paymentResult ? (
            <div className="py-6 space-y-5 text-center" data-testid="payment-result-panel">
              {paymentResult.success ? (
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              ) : (
                <AlertCircle className="w-12 h-12 text-red-600 mx-auto" />
              )}
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  {paymentResult.success ? 'Order Confirmed' : 'Payment Failed'}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{paymentResult.message}</p>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-left text-xs space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Order ID:</span>
                  <span className="text-zinc-900 dark:text-zinc-100">{paymentResult.orderId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Transaction Ref:</span>
                  <span className="text-zinc-900 dark:text-zinc-100">{paymentResult.txRef}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Amount:</span>
                  <span className="text-zinc-900 dark:text-zinc-100">₹{paymentResult.amount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Mode:</span>
                  <span className="text-zinc-900 dark:text-zinc-100">{paymentResult.mode}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const id = paymentResult.orderId;
                  setStep('cart');
                  setPaymentResult(null);
                  onOrderCompleted(id);
                }}
                data-testid="track-placed-order-btn"
                className="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold rounded-lg"
              >
                Track Live Order
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Your bag is empty</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Add dishes from any kitchen to view server-verified pricing.</p>
            </div>
          ) : step === 'cart' ? (
            <>
              {quoteError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {quoteError}
                </div>
              )}

              <div className="space-y-3">
                {(quote?.items ?? []).map((item, idx) => (
                  <div
                    key={`${item.menuItemId}-${idx}`}
                    className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{item.name}</p>
                      {item.selectedCustomizations.length > 0 && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          + {item.selectedCustomizations.join(', ')}
                        </p>
                      )}
                      {item.specialInstructions && (
                        <p className="text-[11px] italic text-zinc-400">Note: {item.specialInstructions}</p>
                      )}
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        ₹{item.lineTotal}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(idx, -1)}
                        className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-semibold tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(idx, 1)}
                        className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(idx)}
                        className="p-1 text-zinc-400 hover:text-red-600 ml-1"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Coupon Box */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    data-testid="coupon-input"
                    placeholder="Coupon code (WELCOME50)"
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setAppliedCoupon(couponCode.trim() || null)}
                    data-testid="apply-coupon-btn"
                    className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
                  >
                    Apply
                  </button>
                </div>
                {quote?.couponMessage && (
                  <p className={`text-xs ${quote.couponValid ? 'text-emerald-600' : 'text-red-600'}`}>
                    {quote.couponMessage}
                  </p>
                )}
              </div>

              {/* Server-Verified Bill Breakdown */}
              {quote && (
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>Item Subtotal (Server Verified)</span>
                    <span>₹{quote.subtotal}</span>
                  </div>
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>Delivery Fee {quote.subtotal >= 499 ? '(Free above ₹499)' : ''}</span>
                    <span>₹{quote.deliveryFee}</span>
                  </div>
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>GST & Platform Tax (5%)</span>
                    <span>₹{quote.tax}</span>
                  </div>
                  {quote.discount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                      <span>Coupon Discount ({quote.couponCode})</span>
                      <span>-₹{quote.discount}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 flex justify-between text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    <span>Total Payable</span>
                    <span>₹{quote.totalAmount}</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Checkout Step */
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Delivery Address
                  </h3>
                  <span className="text-[11px] text-zinc-400">Simulated Map Mode</span>
                </div>

                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`block p-3 rounded-xl border cursor-pointer text-xs ${
                      selectedAddressId === addr.id
                        ? 'border-orange-600 bg-orange-50/40 dark:bg-orange-950/20'
                        : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                      <input
                        type="radio"
                        name="delivery_addr"
                        checked={selectedAddressId === addr.id}
                        onChange={() => setSelectedAddressId(addr.id)}
                        className="accent-orange-600"
                      />
                      <MapPin className="w-3.5 h-3.5 text-orange-600" />
                      {addr.label}
                    </div>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-1 pl-5">
                      {addr.addressLine}, {addr.city} - {addr.pincode}
                    </p>
                  </label>
                ))}

                <label
                  className={`block p-3 rounded-xl border cursor-pointer text-xs space-y-2 ${
                    selectedAddressId === 'custom'
                      ? 'border-orange-600 bg-orange-50/40 dark:bg-orange-950/20'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                    <input
                      type="radio"
                      name="delivery_addr"
                      checked={selectedAddressId === 'custom'}
                      onChange={() => setSelectedAddressId('custom')}
                      className="accent-orange-600"
                    />
                    Enter Delivery Address
                  </div>
                  {selectedAddressId === 'custom' && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={customAddressLine}
                        onChange={(e) => setCustomAddressLine(e.target.value)}
                        data-testid="checkout-address-input"
                        placeholder="Flat, Street, Landmark"
                        className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                      />
                      <input
                        type="text"
                        value={customPincode}
                        onChange={(e) => setCustomPincode(e.target.value)}
                        placeholder="Pincode"
                        className="w-32 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  )}
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Delivery Instructions
                </label>
                <input
                  type="text"
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="Leave at security gate / call on arrival"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              {/* Payment Method */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Payment Method
                  </h3>
                  <span className="text-[11px] text-orange-600 font-medium">Demo Payment Mode</span>
                </div>

                {[
                  { id: 'upi', label: 'UPI (Razorpay Demo Checkout)', icon: Smartphone },
                  { id: 'card', label: 'Debit / Credit Card (Razorpay Demo)', icon: CreditCard },
                  { id: 'cod', label: 'Cash on Delivery', icon: Banknote },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer text-xs font-medium ${
                        paymentMethod === m.id
                          ? 'border-orange-600 bg-orange-50/40 dark:bg-orange-950/20 text-zinc-900 dark:text-zinc-100'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="pay_method"
                        checked={paymentMethod === m.id}
                        onChange={() => setPaymentMethod(m.id as PaymentMethod)}
                        className="accent-orange-600"
                      />
                      <Icon className="w-4 h-4 text-orange-600" />
                      {m.label}
                    </label>
                  );
                })}

                <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-[11px] text-zinc-500 dark:text-zinc-400 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Card numbers, CVVs, and UPI PINs are never stored. Signatures are verified via server-side HMAC-SHA256 in clearly labelled Demo Mode.
                  </span>
                </div>

                {paymentMethod !== 'cod' && (
                  <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={simulatePayFailure}
                      onChange={(e) => setSimulatePayFailure(e.target.checked)}
                      className="accent-red-600"
                    />
                    Simulate payment failure (QA negative test toggle)
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        {cart.length > 0 && step !== 'payment_result' && (
          <div className="p-5 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
            {step === 'cart' ? (
              <button
                type="button"
                disabled={!quote || Boolean(quoteError)}
                onClick={() => {
                  if (!user) {
                    onRequireAuth();
                  } else {
                    setStep('checkout');
                  }
                }}
                data-testid="proceed-checkout-btn"
                className="w-full py-3 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {user ? `Proceed to Checkout · ₹${quote?.totalAmount ?? 0}` : 'Sign In to Checkout'}
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="px-4 py-3 border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-sm font-medium rounded-xl"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handlePlaceOrderAndPay}
                  data-testid="confirm-order-btn"
                  className="flex-1 py-3 bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl"
                >
                  {submitting ? 'Verifying & Placing...' : `Confirm Order · ₹${quote?.totalAmount ?? 0}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
