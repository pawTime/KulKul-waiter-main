import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { OrderCard } from "@/components/dashboard/OrderCard";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { DashboardStats } from "@/components/dashboard/DashboardStats";
import { Loader2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

export type Order = {
  id: string;
  short_id: string;
  table_id: string;
  tables: { code: string };
  order_type: string;
  room_number: string | null;
  guest_name: string | null;
  subtotal: number;
  tax: number;
  service: number;
  total: number;
  status: string;
  print_count: number;
  last_printed_at: string | null;
  special_notes: string | null;
  created_at: string;
  order_items: Array<{
    menu_item_name: string;
    quantity: number;
    unit_price: number;
    item_notes: string | null;
  }>;
};

const Dashboard = () => {
  const { toast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("OPEN");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const prevOrderCountRef = useRef<number>(0);

  const loadOrders = async () => {
    try {
      const { data, error } = await supabase
        .from("orders")
        .select(`
          *,
          tables (code),
          order_items (
            menu_item_name,
            quantity,
            unit_price,
            item_notes
          )
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setOrders(data || []);
    } catch (error: any) {
      toast({
        title: "Error Loading Orders",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();

    // Initialize audio
    const initAudio = () => {
      if (!audioRef.current) {
        audioRef.current = new Audio();
        audioRef.current.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
      }
    };

    // Enable audio on first user interaction
    const enableAudio = () => {
      if (!hasInteracted) {
        initAudio();
        setHasInteracted(true);
      }
    };

    document.addEventListener('click', enableAudio);
    document.addEventListener('touchstart', enableAudio);

    // Realtime subscription
    const channel = supabase
      .channel("orders-channel")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
        },
        () => {
          loadOrders();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener('click', enableAudio);
      document.removeEventListener('touchstart', enableAudio);
    };
  }, [hasInteracted]);

  // Play sound when new orders arrive
  useEffect(() => {
    const newOrderCount = orders.filter(o => o.status === "NEW").length;
    
    if (prevOrderCountRef.current > 0 && newOrderCount > prevOrderCountRef.current && hasInteracted) {
      playNewOrderSound();
    }
    
    prevOrderCountRef.current = newOrderCount;
  }, [orders, hasInteracted]);

  const playNewOrderSound = () => {
    const synth = window.speechSynthesis;
    if (synth && hasInteracted) {
      const utterance = new SpeechSynthesisUtterance("pesanan baru");
      utterance.lang = "id-ID";
      utterance.rate = 1.0;
      synth.speak(utterance);
    }
  };

  const filteredOrders = statusFilter === "OPEN" 
    ? orders.filter(order => order.status === "NEW" || order.status === "PRINTED")
    : orders.filter(order => order.status === statusFilter);

  const stats = {
    total: orders.length,
    open: orders.filter(o => o.status === "NEW" || o.status === "PRINTED").length,
    new: orders.filter(o => o.status === "NEW").length,
    done: orders.filter(o => o.status === "DONE").length,
    cancelled: orders.filter(o => o.status === "CANCELLED").length,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
      <DashboardHeader />
      
      <div className="max-w-7xl mx-auto p-6">
        <DashboardStats stats={stats} />

        <Tabs value={statusFilter} onValueChange={setStatusFilter} className="mt-6">
          <TabsList className="grid w-full grid-cols-4 max-w-2xl mx-auto">
            <TabsTrigger value="OPEN" className="relative">
              OpenCheck
              {stats.open > 0 && (
                <Badge variant="destructive" className="ml-2 h-5 min-w-5 px-1.5">
                  {stats.open}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="NEW" className="relative">
              New
              {stats.new > 0 && (
                <Badge variant="destructive" className="ml-2 h-5 min-w-5 px-1.5">
                  {stats.new}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="DONE" className="relative">
              Done
              {stats.done > 0 && (
                <Badge variant="secondary" className="ml-2 h-5 min-w-5 px-1.5">
                  {stats.done}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="CANCELLED" className="relative">
              Cancelled
              {stats.cancelled > 0 && (
                <Badge variant="outline" className="ml-2 h-5 min-w-5 px-1.5">
                  {stats.cancelled}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value={statusFilter} className="mt-6">
            {filteredOrders.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-muted-foreground">No orders found</p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredOrders.map((order) => (
                  <OrderCard key={order.id} order={order} onUpdate={loadOrders} />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default Dashboard;
