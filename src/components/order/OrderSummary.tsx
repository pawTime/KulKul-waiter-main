import { useRef, useState, useEffect, useMemo } from "react";
import { CartItem } from "@/pages/Order";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import {
  Loader2,
  ShoppingCart,
  ChevronUp,
  ChevronDown,
} from "lucide-react";

interface OrderSummaryProps {
  cart: CartItem[];
  table: any;
  isInhouse: boolean;
  guestInfo: { roomNumber: string; guestName: string };
  locationAllowed: boolean;
  onOrderComplete: () => void;
}

export const OrderSummary = ({
  cart,
  table,
  isInhouse,
  guestInfo,
  locationAllowed,
  onOrderComplete,
}: OrderSummaryProps) => {
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen] = useState(false); // ← panel collapse/expand

  // ====== Sound setup ======
  const successAudioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const src =
      import.meta.env.VITE_SOUND_ORDER_SUCCESS ||
      "/sounds/";
    successAudioRef.current = new Audio(src);
    successAudioRef.current.preload = "auto";
    successAudioRef.current.volume = 0.8;
  }, []);

  const playSuccessSound = async () => {
    try {
      await successAudioRef.current?.play();
    } catch {
      try {
        const Ctx =
          (window as any).AudioContext || (window as any).webkitAudioContext;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
      } catch {
        /* ignore */
      }
    }
    if (navigator.vibrate) navigator.vibrate(50);
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
    }).format(price);

  // gunakan useMemo supaya efisien saat re-render
  const { subtotal, tax, service, total } = useMemo(() => {
    const st = cart.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const tx = st * 0.11;
    const sv = st * 0.05;
    return { subtotal: st, tax: tx, service: sv, total: st + tx + sv };
  }, [cart]);

  const handleSubmitOrder = async () => {
    if (!locationAllowed) {
      toast({
        title: "Location Restricted",
        description: "You can only place orders from within DKPH area.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);

    try {
      const shortId = await generateShortId();

      const { data: orderData, error: orderError } = await supabase
        .from("orders")
        .insert({
          short_id: shortId,
          table_id: table.id,
          order_type: isInhouse ? "inhouse" : "walkin",
          room_number: isInhouse ? guestInfo.roomNumber : null,
          guest_name: isInhouse ? guestInfo.guestName : null,
          subtotal,
          tax,
          service,
          total,
        })
        .select()
        .single();
      if (orderError) throw orderError;

      const orderItems = cart.map((item) => ({
        order_id: orderData.id,
        menu_item_id: item.id,
        menu_item_name: item.name,
        quantity: item.quantity,
        unit_price: item.price,
        item_notes: item.notes || null,
      }));

      const { error: itemsError } = await supabase
        .from("order_items")
        .insert(orderItems);
      if (itemsError) throw itemsError;

      await playSuccessSound();

      toast({
        title: "Order Placed Successfully!",
        description: `Order ID: ${shortId}. Your order is being prepared.`,
      });

      onOrderComplete();
      setOpen(false);
    } catch (error: any) {
      toast({
        title: "Error Submitting Order",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const generateShortId = async () => {
    const { data, error } = await supabase.rpc("generate_short_id");
    if (error) throw error;
    return data;
  };

  // ====== UI ======
  // Bar ringkas (selalu terlihat)
  return (
    <>
      {/* Compact bar */}
      <div className="fixed bottom-0 left-0 right-0 z-50 px-3 pb-3">
        <button
          className="w-full"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="order-summary-panel"
        >
          <div className="mx-auto max-w-2xl rounded-2xl bg-card shadow-xl border px-4 py-3 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10">
              <ShoppingCart className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 text-left">
              <div className="text-sm font-semibold">
                {cart.length} {cart.length === 1 ? "item" : "items"} ·{" "}
                <span className="text-primary">{formatPrice(total)}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {open ? "Tap to hide" : "Tap to review your order"}
              </div>
            </div>
            {open ? (
              <ChevronDown className="h-5 w-5 text-muted-foreground" />
            ) : (
              <ChevronUp className="h-5 w-5 text-muted-foreground" />
            )}
          </div>
        </button>
      </div>

      {/* Panel detail */}
      {open && (
        <Card
          id="order-summary-panel"
          className="fixed bottom-[64px] left-0 right-0 p-5 rounded-t-3xl shadow-2xl bg-card z-50 border"
        >
          <div className="mx-auto max-w-2xl space-y-4">
            {/* Daftar item */}
            <div className="max-h-56 overflow-auto pr-1">
              {cart.map((it) => (
                <div
                  key={it.id}
                  className="flex items-start justify-between py-2 border-b last:border-b-0"
                >
                  <div className="text-sm">
                    <div className="font-medium">{it.name}</div>
                    {it.notes && (
                      <div className="text-xs text-muted-foreground">
                        {it.notes}
                      </div>
                    )}
                  </div>
                  <div className="text-right text-sm shrink-0">
                    <div className="opacity-70">
                      {it.quantity} × {formatPrice(it.price)}
                    </div>
                    <div className="font-semibold">
                      {formatPrice(it.price * it.quantity)}
                    </div>
                  </div>
                </div>
              ))}
              {cart.length === 0 && (
                <div className="text-center text-sm text-muted-foreground py-8">
                  Your cart is empty.
                </div>
              )}
            </div>

            {/* Rincian harga */}
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Tax (11%)</span>
                <span>{formatPrice(tax)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Service (5%)</span>
                <span>{formatPrice(service)}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2 border-t">
                <span>Total</span>
                <span className="text-primary">{formatPrice(total)}</span>
              </div>
            </div>

            {/* CTA */}
            <Button
              onClick={handleSubmitOrder}
              disabled={submitting || !locationAllowed || cart.length === 0}
              className="w-full h-11 text-base"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                  Placing Order...
                </>
              ) : (
                "Place Order"
              )}
            </Button>

            {/* Pesan lokasi – hanya saat benar-benar tidak allowed */}
            {!locationAllowed && (
              <p className="text-center text-xs text-destructive">
                Location verification required to place order
              </p>
            )}
          </div>
        </Card>
      )}
    </>
  );
};
