import { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { GuestTypeSelect } from "@/components/order/GuestTypeSelect";
import { GuestInfoForm } from "@/components/order/GuestInfoForm";
import { MenuSelection } from "@/components/order/MenuSelection";
import { OrderSummary } from "@/components/order/OrderSummary";
import { LocationRestriction } from "@/components/order/LocationRestriction";
import { Loader2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export type MenuItem = {
  id: string;
  name: string;
  category: string;
  price: number;
  description: string | null;
  available: boolean;
  image_url: string | null;
};

export type CartItem = MenuItem & {
  quantity: number;
  notes?: string;
};

type TableRow = {
  id: string;
  code: string;
  rvc_id: string;
};

const Order = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tableCode = searchParams.get("table");
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [table, setTable] = useState<TableRow | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);

  const [step, setStep] = useState<"guestType" | "guestInfo" | "menu">("guestType");
  const [isInhouse, setIsInhouse] = useState<boolean | null>(null);
  const [guestInfo, setGuestInfo] = useState({ roomNumber: "", guestName: "" });

  // ⬇️ baca status lokasi dari sessionStorage saat pertama render
  const [locationAllowed, setLocationAllowed] = useState<boolean>(() => {
    return sessionStorage.getItem("ewaiter_loc_allowed") === "1";
  });

  // helper untuk menerima status dari LocationRestriction + persist
  const handleLocationChange = (allowed: boolean) => {
    setLocationAllowed(allowed);
    sessionStorage.setItem("ewaiter_loc_allowed", allowed ? "1" : "0");
  };

  useEffect(() => {
    const loadData = async () => {
      if (!tableCode) {
        toast({
          title: "Invalid QR Code",
          description: "Table information is missing.",
          variant: "destructive",
        });
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        // 1) Meja (sekalian rvc_id)
        const { data: tableData, error: tableError } = await supabase
          .from("tables")
          .select("id, code, rvc_id")
          .eq("code", tableCode)
          .single();

        if (tableError || !tableData) throw tableError || new Error("Table not found");

        setTable(tableData as TableRow);

        // 2) Menu untuk RVC ini saja (penting agar menu lama tidak muncul)
        const { data: menuData, error: menuError } = await supabase
          .from("menu_items")
          .select("id, name, category, price, description, available, image_url")
          .eq("rvc_id", tableData.rvc_id)
          .eq("available", true)
          .order("category", { ascending: true })
          .order("name", { ascending: true });

        if (menuError) throw menuError;

        setMenuItems((menuData || []) as MenuItem[]);
      } catch (error: any) {
        toast({
          title: "Error Loading Data",
          description: error?.message || "Failed to load table/menu",
          variant: "destructive",
        });
        setTable(null);
        setMenuItems([]);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [tableCode, toast]);

  const handleGuestTypeSelect = (inhouse: boolean) => {
    setIsInhouse(inhouse);
    setStep(inhouse ? "guestInfo" : "menu");
  };

  const handleGuestInfoSubmit = (info: { roomNumber: string; guestName: string }) => {
    setGuestInfo(info);
    setStep("menu");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!table) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background p-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground mb-2">Table Not Found</h1>
          <p className="text-muted-foreground">Please scan a valid QR code.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
      <div className="max-w-2xl mx-auto p-6 pb-24">
        <div className="mb-8">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/")}
            className="mb-4"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="text-center">
            <div className="inline-block px-4 py-2 bg-primary/10 rounded-full mb-4">
              <p className="text-sm font-medium text-primary">Table {table.code}</p>
            </div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent mb-2">
              Kulkul Restaurant
            </h1>
            <p className="text-muted-foreground">Welcome to our dining experience</p>
          </div>
        </div>

        {/* Geofence (200m) – status dikirim ke parent + disimpan di sessionStorage */}
        <LocationRestriction
          onLocationChange={handleLocationChange}
          className="mb-6"
          // center default sudah diset di komponen (koordinatmu)
          radiusM={200}
          requireHighAccuracy
          live
          maxAccuracyBufferM={150000} // longgar untuk desktop/wifi; turunkan untuk produksi
          showDebug
        />

        {step === "guestType" && (
          <GuestTypeSelect onSelect={handleGuestTypeSelect} />
        )}

        {step === "guestInfo" && (
          <GuestInfoForm
            onSubmit={handleGuestInfoSubmit}
            onBack={() => setStep("guestType")}
          />
        )}

        {step === "menu" && (
          <>
            <MenuSelection
              menuItems={menuItems}
              cart={cart}
              onCartChange={setCart}
            />

            {cart.length > 0 && isInhouse !== null && (
              <OrderSummary
                cart={cart}
                table={table}
                isInhouse={isInhouse} 
                guestInfo={guestInfo}
                locationAllowed={locationAllowed}
                onOrderComplete={() => {
                  setCart([]);
                  setStep("guestType");
                  setIsInhouse(null);
                  setGuestInfo({ roomNumber: "", guestName: "" });
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Order;
