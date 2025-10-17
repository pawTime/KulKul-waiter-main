import { useState, useRef, useEffect, type MutableRefObject } from "react";
import { Order } from "@/pages/Dashboard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Printer, Eye, CheckCircle, XCircle, Clock, Home, User } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface OrderCardProps {
  order: Order;
  onUpdate: () => void;
}

/** ===== Notif sound setup (global guard supaya tidak dobel) ===== */
const NEW_ORDER_SOUND_MAX_AGE_MS = 2 * 60 * 1000; // 2 menit
const playedIds: Set<string> =
  (window as any).__ewaiter_played_new_orders__ || new Set<string>();
(window as any).__ewaiter_played_new_orders__ = playedIds;

/** ====== TTS env (lebih realistis) ====== */
const TTS_ENABLED = (import.meta.env.VITE_TTS_ENABLED ?? "true").toString() !== "false";
const TTS_LANG = (import.meta.env.VITE_TTS_LANG as string) || "id-ID";
const TTS_RATE = Number(import.meta.env.VITE_TTS_RATE ?? 1.0);
const TTS_PITCH = Number(import.meta.env.VITE_TTS_PITCH ?? 1.0);
const TTS_VOLUME = Number(import.meta.env.VITE_TTS_VOLUME ?? 1.0);
const TTS_VOICE_HINT = (import.meta.env.VITE_TTS_VOICE_HINT as string) || "";
const TTS_STYLE = (import.meta.env.VITE_TTS_STYLE as string) || "warm";

type SpeakPart = {
  text: string;
  rate?: number;
  pitch?: number;
  pauseMs?: number;
  volume?: number;
};

/** ===== Utils (global) ===== */
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const once = (utt: SpeechSynthesisUtterance, event: "end" | "error") =>
  new Promise<void>(resolve => {
    const handler = () => resolve();
    utt.addEventListener(event, handler, { once: true });
  });
const jitter = (base: number, pct = 0.04) => base * (1 + (Math.random() * 2 - 1) * pct);

const ensureVoicesLoaded = () =>
  new Promise<SpeechSynthesisVoice[]>((resolve) => {
    if (!("speechSynthesis" in window)) return resolve([]);
    const synth = window.speechSynthesis;
    let voices = synth.getVoices();
    if (voices.length) return resolve(voices);
    const onVoices = () => {
      voices = synth.getVoices();
      synth.removeEventListener("voiceschanged", onVoices as any);
      resolve(voices);
    };
    synth.addEventListener("voiceschanged", onVoices as any);
    setTimeout(() => resolve(synth.getVoices()), 1500);
  });

function pickVoice(
  voices: SpeechSynthesisVoice[],
  lang: string,
  hint: string
): SpeechSynthesisVoice | undefined {
  const byHint = hint ? voices.find(v => v.name.toLowerCase().includes(hint.toLowerCase())) : undefined;
  if (byHint) return byHint;

  // Prefer natural vendors jika ada
  const vendorPref = voices.find(
    v =>
      v.lang?.toLowerCase().startsWith(lang.toLowerCase()) &&
      /(google|microsoft|natural|siri)/i.test(v.name)
  );
  if (vendorPref) return vendorPref;

  const byLang = voices.find(v => v.lang?.toLowerCase().startsWith(lang.toLowerCase()));
  return byLang || voices[0];
}

export const OrderCard = ({ order, onUpdate }: OrderCardProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  /** ===== Audio element (sound/beep) ===== */
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const src =
      import.meta.env.VITE_SOUND_NEW_ORDER || "/sounds/that-was-quick-606.ogg";
    const a = new Audio(src);
    a.preload = "auto";
    a.volume = 0.9;
    audioRef.current = a;
  }, []);

  /** ====== TTS queue (agar tidak numpuk) ====== */
  const ttsQueueRef = useRef<Promise<void>>(Promise.resolve());

  /** ====== Helpers UI ====== */
  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
    }).format(price);
  };

  /** ====== TTS Helpers (di dalam komponen agar bisa akses refs) ====== */
  async function speakParts(parts: SpeakPart[]) {
    if (!TTS_ENABLED || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const voices = await ensureVoicesLoaded();
    const voice = pickVoice(voices, TTS_LANG, TTS_VOICE_HINT);

    // gaya halus default
    const styleBase =
      TTS_STYLE === "warm"
        ? { rate: 0.97, pitch: 1.03 }
        : TTS_STYLE === "calm"
        ? { rate: 0.93, pitch: 1.0 }
        : { rate: TTS_RATE, pitch: TTS_PITCH };

    ttsQueueRef.current = ttsQueueRef.current.then(async () => {
      try {
        synth.cancel(); // hentikan sisa antrian lama
      } catch {}
      for (const p of parts) {
        const u = new SpeechSynthesisUtterance(p.text);
        if (voice) u.voice = voice;
        u.lang = voice?.lang || TTS_LANG;
        u.rate = clamp(jitter(p.rate ?? styleBase.rate ?? TTS_RATE, 0.03), 0.75, 1.35);
        u.pitch = clamp(jitter(p.pitch ?? styleBase.pitch ?? TTS_PITCH, 0.04), 0.6, 1.5);
        u.volume = clamp(p.volume ?? TTS_VOLUME, 0, 1);
        const done = once(u, "end");
        synth.speak(u);
        await done;
        if (p.pauseMs) await delay(p.pauseMs);
      }
    });

    // opsional: bila pemanggil ingin menunggu selesai
    await ttsQueueRef.current;
  }

  function numberToSpeechIDR(amount: number) {
    const n = new Intl.NumberFormat("id-ID").format(amount);
    return `${n} rupiah`;
  }

  function itemsToSpeech(order: Order) {
    const list = order.order_items.slice(0, 3).map(i => {
      const base = `${i.quantity} ${i.menu_item_name}`;
      return i.item_notes ? `${base}, catatan: ${i.item_notes}` : base;
    });
    const extra = order.order_items.length > 3 ? `, dan ${order.order_items.length - 3} item lainnya.` : ".";
    return list.length ? `Rincian: ${list.join(", ")}${extra}` : "";
  }

  async function playNewOrderSoundAwait() {
    try {
      const a = audioRef.current;
      if (a) {
        a.currentTime = 0;
        await a.play();
        await new Promise<void>(res => {
          const end = () => { a.removeEventListener("ended", end); res(); };
          a.addEventListener("ended", end);
        });
      } else {
        throw new Error("no audio");
      }
    } catch {
      // fallback beep
      try {
        const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as any;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
        await delay(200);
      } catch {
        /* ignore */
      }
    }
    if ((navigator as any).vibrate) (navigator as any).vibrate([30, 40, 30]);
  }

  const announceNewOrder = async () => {
    try {
      const parts: SpeakPart[] = [
        { text: "Ada pesanan baru.", rate: 0.95, pitch: 1.05, pauseMs: 120 },
        { text: `Meja ${order.tables.code}.`, pauseMs: 80 },
        { text: `Totalnya ${numberToSpeechIDR(order.total)}.`, rate: 0.98, pauseMs: 140 },
      ];
      const detail = itemsToSpeech(order);
      if (detail) parts.push({ text: detail, rate: 1.02 });

      await speakParts(parts);
    } catch {
      /* ignore */
    }
  };

  /** ===== Bunyi + TTS saat order NEW muncul pertama kali ===== */
  useEffect(() => {
    if (order.status !== "NEW") return;
    if (playedIds.has(order.id)) return;
    const createdAt =
      new Date(order.created_at).getTime?.() ?? Date.parse(order.created_at as any);
    const age = Date.now() - createdAt;
    if (Number.isFinite(age) && age <= NEW_ORDER_SOUND_MAX_AGE_MS) {
      playedIds.add(order.id);
      (async () => {
        await playNewOrderSoundAwait();
        await announceNewOrder();
      })();
    }
  }, [order.id, order.status, order.created_at]);

  /** ====== Actions ====== */
  const handlePrint = async (isReprint: boolean = false) => {
    setLoading(true);
    try {
      const newPrintCount = isReprint ? order.print_count : order.print_count + 1;
      const { error: updateError } = await supabase
        .from("orders")
        .update({
          status: "PRINTED",
          print_count: newPrintCount,
          last_printed_at: new Date().toISOString(),
        })
        .eq("id", order.id);
      if (updateError) throw updateError;

      await supabase.from("print_logs").insert({
        order_id: order.id,
        action: isReprint ? "REPRINT" : "PRINT",
        user_ip: "demo-ip",
      });

      toast({
        title: isReprint ? "Order Reprinted" : "Order Printed",
        description: `Order ${order.short_id} sent to printer.`,
      });

      onUpdate();
    } catch (error: any) {
      toast({
        title: "Print Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDone = async () => {
    setLoading(true);
    try {
      const { error } = await supabase
        .from("orders")
        .update({ status: "DONE" })
        .eq("id", order.id);
      if (error) throw error;

      await supabase.from("print_logs").insert({
        order_id: order.id,
        action: "DONE",
        user_ip: "demo-ip",
      });

      toast({
        title: "Order Completed",
        description: `Order ${order.short_id} marked as done.`,
      });

      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    setLoading(true);
    try {
      const { error } = await supabase
        .from("orders")
        .update({ status: "CANCELLED" })
        .eq("id", order.id);
      if (error) throw error;

      await supabase.from("print_logs").insert({
        order_id: order.id,
        action: "CANCEL",
        user_ip: "demo-ip",
      });

      toast({
        title: "Order Cancelled",
        description: `Order ${order.short_id} has been cancelled.`,
      });

      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = () => {
    const statusConfig = {
      NEW: {
        variant: "default" as const,
        label: "New",
        color: "bg-warning/10 text-warning hover:bg-warning/20",
      },
      PRINTED: {
        variant: "secondary" as const,
        label: "Printed",
        color: "bg-secondary/10 text-secondary hover:bg-secondary/20",
      },
      DONE: {
        variant: "default" as const,
        label: "Done",
        color: "bg-success/10 text-success hover:bg-success/20",
      },
      CANCELLED: { variant: "destructive" as const, label: "Cancelled", color: "" },
    };

    const config = statusConfig[order.status as keyof typeof statusConfig];
    return (
      <Badge variant={config.variant} className={config.color}>
        {config.label}
      </Badge>
    );
  };

  return (
    <Card className="p-4 hover:shadow-lg transition-all">
      <div className="space-y-4">
        <div className="flex justify-between items-start">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-bold text-lg">#{order.short_id}</h3>
              {getStatusBadge()}
            </div>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDistanceToNow(new Date(order.created_at), { addSuffix: true })}
              </span>
              <span>Table {order.tables.code}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {order.order_type === "inhouse" ? (
              <Badge variant="outline" className="gap-1">
                <Home className="h-3 w-3" />
                Inhouse
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1">
                <User className="h-3 w-3" />
                Walk-in
              </Badge>
            )}
          </div>
        </div>

        {order.order_type === "inhouse" && (
          <div className="text-sm bg-muted/50 p-2 rounded">
            <p>
              <strong>Room:</strong> {order.room_number}
            </p>
            <p>
              <strong>Guest:</strong> {order.guest_name}
            </p>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-semibold">Items:</p>
          {order.order_items.slice(0, 2).map((item, idx) => (
            <div key={idx} className="flex justify-between text-sm">
              <span>
                {item.quantity}x {item.menu_item_name}
                {item.item_notes && (
                  <span className="text-muted-foreground italic">
                    {" "}
                    ({item.item_notes})
                  </span>
                )}
              </span>
              <span>{formatPrice(item.unit_price * item.quantity)}</span>
            </div>
          ))}
          {order.order_items.length > 2 && (
            <p className="text-sm text-muted-foreground">
              +{order.order_items.length - 2} more items
            </p>
          )}
        </div>

        <Separator />

        <div className="flex justify-between items-center font-bold">
          <span>Total</span>
          <span className="text-primary text-lg">{formatPrice(order.total)}</span>
        </div>

        <div className="flex gap-2 flex-wrap">
          {(order.status === "NEW" || order.status === "PRINTED") && (
            <>
              <Button
                size="sm"
                onClick={() => handlePrint(false)}
                disabled={loading}
                className="flex-1"
              >
                <Printer className="h-4 w-4 mr-1" />
                Print
              </Button>

              <Button
                size="sm"
                onClick={handleDone}
                disabled={loading}
                className="flex-1"
                variant="outline"
              >
                <CheckCircle className="h-4 w-4 mr-1" />
                Done
              </Button>

              <Button
                size="sm"
                variant="destructive"
                onClick={handleCancel}
                disabled={loading}
              >
                <XCircle className="h-4 w-4 mr-1" />
                Cancel
              </Button>
            </>
          )}

          {order.status === "DONE" && (
            <>
              <Button
                size="sm"
                onClick={() => handlePrint(true)}
                disabled={loading}
                className="flex-1"
              >
                <Printer className="h-4 w-4 mr-1" />
                Print
              </Button>

              <Dialog>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" className="flex-1">
                    <Eye className="h-4 w-4 mr-1" />
                    Recall
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle>Order Details - #{order.short_id}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Table</p>
                      <p className="font-semibold">{order.tables.code}</p>
                    </div>

                    {order.order_type === "inhouse" && (
                      <div>
                        <p className="text-sm text-muted-foreground">Guest Info</p>
                        <p>Room: {order.room_number}</p>
                        <p>Name: {order.guest_name}</p>
                      </div>
                    )}

                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Items</p>
                      {order.order_items.map((item, idx) => (
                        <div key={idx} className="flex justify-between py-1">
                          <span>
                            {item.quantity}x {item.menu_item_name}
                            {item.item_notes && (
                              <span className="block text-xs text-muted-foreground italic">
                                Note: {item.item_notes}
                              </span>
                            )}
                          </span>
                          <span>{formatPrice(item.unit_price * item.quantity)}</span>
                        </div>
                      ))}
                    </div>

                    <Separator />

                    <div className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span>Subtotal</span>
                        <span>{formatPrice(order.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-sm text-muted-foreground">
                        <span>Tax (11%)</span>
                        <span>{formatPrice(order.tax)}</span>
                      </div>
                      <div className="flex justify-between text-sm text-muted-foreground">
                        <span>Service (5%)</span>
                        <span>{formatPrice(order.service)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-lg pt-2 border-t">
                        <span>Total</span>
                        <span className="text-primary">{formatPrice(order.total)}</span>
                      </div>
                    </div>

                    <div className="text-xs text-muted-foreground">
                      <p>Print Count: {order.print_count}</p>
                      {order.last_printed_at && (
                        <p>
                          Last Printed:{" "}
                          {formatDistanceToNow(new Date(order.last_printed_at), {
                            addSuffix: true,
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </>
          )}

          {order.status === "CANCELLED" && (
            <Dialog>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="w-full">
                  <Eye className="h-4 w-4 mr-1" />
                  Recall
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Order Details - #{order.short_id}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Table</p>
                    <p className="font-semibold">{order.tables.code}</p>
                  </div>

                  {order.order_type === "inhouse" && (
                    <div>
                      <p className="text-sm text-muted-foreground">Guest Info</p>
                      <p>Room: {order.room_number}</p>
                      <p>Name: {order.guest_name}</p>
                    </div>
                  )}

                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Items</p>
                    {order.order_items.map((item, idx) => (
                      <div key={idx} className="flex justify-between py-1">
                        <span>
                          {item.quantity}x {item.menu_item_name}
                          {item.item_notes && (
                            <span className="block text-xs text-muted-foreground italic">
                              Note: {item.item_notes}
                            </span>
                          )}
                        </span>
                        <span>{formatPrice(item.unit_price * item.quantity)}</span>
                      </div>
                    ))}
                  </div>

                  <Separator />

                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span>Subtotal</span>
                      <span>{formatPrice(order.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>Tax (11%)</span>
                      <span>{formatPrice(order.tax)}</span>
                    </div>
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>Service (5%)</span>
                      <span>{formatPrice(order.service)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-lg pt-2 border-t">
                      <span>Total</span>
                      <span className="text-primary">{formatPrice(order.total)}</span>
                    </div>
                  </div>

                  <div className="text-xs text-muted-foreground">
                    <p>Print Count: {order.print_count}</p>
                    {order.last_printed_at && (
                      <p>
                        Last Printed:{" "}
                        {formatDistanceToNow(new Date(order.last_printed_at), {
                          addSuffix: true,
                        })}
                      </p>
                    )}
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {order.print_count > 0 && (
          <p className="text-xs text-muted-foreground text-center">
            Printed {order.print_count} {order.print_count === 1 ? "time" : "times"}
          </p>
        )}
      </div>
    </Card>
  );
};
