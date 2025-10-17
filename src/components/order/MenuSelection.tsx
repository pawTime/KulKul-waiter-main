import { useMemo, useState } from "react";
import { MenuItem, CartItem } from "@/pages/Order";
import { MenuItemCard } from "./MenuItemCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, ArrowUpDown } from "lucide-react";

interface MenuSelectionProps {
  menuItems: MenuItem[];
  cart: CartItem[];
  onCartChange: (cart: CartItem[]) => void;
}

type SortKey = "name" | "priceLow" | "priceHigh";

export const MenuSelection = ({ menuItems, cart, onCartChange }: MenuSelectionProps) => {
  const categories = useMemo(
    () => Array.from(new Set(menuItems.map((i) => i.category))).sort(),
    [menuItems]
  );

  const [selectedCategory, setSelectedCategory] = useState<string>(categories[0] || "");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("name");

  // --- cart helpers ---
  const addToCart = (item: MenuItem, quantity: number, notes?: string) => {
    const idx = cart.findIndex((c) => c.id === item.id);
    if (idx >= 0) {
      const next = [...cart];
      next[idx] = {
        ...next[idx],
        quantity: next[idx].quantity + quantity,
        notes: notes ?? next[idx].notes,
      };
      onCartChange(next);
    } else {
      onCartChange([...cart, { ...item, quantity, notes }]);
    }
  };

  const updateCartItem = (itemId: string, quantity: number) => {
    if (quantity <= 0) onCartChange(cart.filter((c) => c.id !== itemId));
    else onCartChange(cart.map((c) => (c.id === itemId ? { ...c, quantity } : c)));
  };

  const getCartQuantity = (itemId: string) =>
    cart.find((c) => c.id === itemId)?.quantity || 0;

  // --- filter & sort ---
  const filteredCounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const counts = new Map<string, number>(categories.map((c) => [c, 0]));
    for (const item of menuItems) {
      const match =
        !q ||
        `${item.name} ${item.category} ${item.description ?? ""}`
          .toLowerCase()
          .includes(q);
      if (match) counts.set(item.category, (counts.get(item.category) || 0) + 1);
    }
    return counts;
  }, [menuItems, categories, query]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = menuItems.filter(
      (i) =>
        i.category === selectedCategory &&
        (!q ||
          `${i.name} ${i.category} ${i.description ?? ""}`
            .toLowerCase()
            .includes(q))
    );
    const sorted = [...base];
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "priceLow") sorted.sort((a, b) => a.price - b.price);
    if (sort === "priceHigh") sorted.sort((a, b) => b.price - a.price);
    return sorted;
  }, [menuItems, selectedCategory, query, sort]);

  return (
    <div className="space-y-6">
      {/* Header + Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold">Menu</h2>
          <p className="text-sm text-muted-foreground">
            Pilih kategori, cari, dan urutkan item.
          </p>
        </div>

        <div className="flex w-full gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama / deskripsi..."
              className="pl-8"
            />
          </div>

          <Button
            variant="outline"
            className="gap-2"
            onClick={() =>
              setSort((p) => (p === "name" ? "priceLow" : p === "priceLow" ? "priceHigh" : "name"))
            }
            title="Ubah urutan"
          >
            <ArrowUpDown className="h-4 w-4" />
            {sort === "name" ? "Nama" : sort === "priceLow" ? "Harga ↑" : "Harga ↓"}
          </Button>
        </div>
      </div>

      {/* Tabs kategori TANPA sticky & TANPA scrollbar */}
      <Tabs value={selectedCategory} onValueChange={setSelectedCategory} className="w-full">
        {/* TabsList wrap ke beberapa baris agar tidak perlu scroll */}
        <TabsList
          className="
            w-full justify-start gap-2
            flex flex-wrap h-auto bg-transparent p-0
          "
        >
          {categories.map((category) => {
            const count = filteredCounts.get(category) || 0;
            const active = selectedCategory === category;
            return (
              <TabsTrigger
                key={category}
                value={category}
                className={[
                  "rounded-full px-4 py-2 text-sm",
                  "border shadow-sm transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card hover:bg-muted",
                ].join(" ")}
              >
                <span className="mr-2">{category}</span>
                <Badge
                  variant={active ? "default" : "secondary"}
                  className={active ? "bg-primary text-primary-foreground" : ""}
                >
                  {count}
                </Badge>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {/* Content */}
        {categories.map((category) => (
          <TabsContent key={category} value={category} className="mt-6">
            {selectedCategory === category && (
              <>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-lg font-semibold">
                    {category}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      • {visibleItems.length} item
                    </span>
                  </h3>
                </div>

                {visibleItems.length === 0 ? (
                  <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
                    Tidak ada item yang cocok. Coba ubah kata kunci.
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleItems.map((item) => (
                      <MenuItemCard
                        key={item.id}
                        item={item}
                        cartQuantity={getCartQuantity(item.id)}
                        onAddToCart={addToCart}
                        onUpdateQuantity={updateCartItem}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};
