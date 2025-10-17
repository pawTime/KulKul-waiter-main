// src/components/order/LocationRestriction.tsx
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MapPin, CheckCircle2, XCircle, RefreshCw } from "lucide-react";

type LocStatus = "checking" | "allowed" | "denied";
type Center = { lat: number; lon: number };

interface LocationRestrictionProps {
  onLocationChange: (allowed: boolean) => void;
  /** Boleh kosong: default = lokasimu (Koms) */
  center?: Center;
  /** Radius dasar (meter). Default 200 m. */
  radiusM?: number;
  className?: string;
  /** Live update: gunakan watchPosition. Default true agar cepat presisi. */
  live?: boolean;
  /** Paksa high accuracy. Default true. */
  requireHighAccuracy?: boolean;
  /** Batasi tambahan buffer akurasi (meter). Default 200 m. */
  maxAccuracyBufferM?: number;
  /** Tampilkan info debug (jarak, akurasi). Default true. */
  showDebug?: boolean;
}

// Default pusat geofence (yang kamu kirim tadi)
const DEFAULT_CENTER: Center = { lat: -8.791583, lon: 115.174583 };

export const LocationRestriction = ({
  onLocationChange,
  center,
  radiusM = 200,
  className,
  live = true,
  requireHighAccuracy = true,
  maxAccuracyBufferM = 200,
  showDebug = true,
}: LocationRestrictionProps) => {
  const [status, setStatus] = useState<LocStatus>("checking");
  const [message, setMessage] = useState("Verifying location…");
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastAllowedRef = useRef<boolean | null>(null); // ← untuk hindari spam

  const effectiveCenter = center ?? DEFAULT_CENTER;

  // helper: push status ke parent + persist
  const pushAllowed = (allowed: boolean) => {
    if (lastAllowedRef.current !== allowed) {
      lastAllowedRef.current = allowed;
      onLocationChange(allowed);
      sessionStorage.setItem("ewaiter_loc_allowed", allowed ? "1" : "0");
    }
  };

  useEffect(() => {
    startCheck();
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveCenter.lat, effectiveCenter.lon, radiusM, live, requireHighAccuracy, maxAccuracyBufferM]);

  const startCheck = () => {
    setStatus("checking");
    setMessage("Verifying location…");
    setDistanceM(null);
    setAccuracyM(null);

    if (!("geolocation" in navigator)) {
      deny("Geolocation not supported by this browser");
      return;
    }

    const opts: PositionOptions = {
      enableHighAccuracy: requireHighAccuracy,
      timeout: 15000,
      maximumAge: 0,
    };

    if (live) {
      watchIdRef.current = navigator.geolocation.watchPosition(onSuccess, onError, opts);
    } else {
      navigator.geolocation.getCurrentPosition(onSuccess, onError, opts);
    }
  };

  const onSuccess = (pos: GeolocationPosition) => {
    const { latitude, longitude, accuracy } = pos.coords;
    const dist = haversineMeters(latitude, longitude, effectiveCenter.lat, effectiveCenter.lon);
    const buffer = Math.min(Math.max(accuracy || 0, 0), maxAccuracyBufferM);

    setDistanceM(dist);
    setAccuracyM(accuracy || null);

    const effectiveRadius = radiusM + buffer;

    if (dist <= effectiveRadius) {
      allow("Location verified. You can place orders.");
    } else {
      deny("Outside allowed area. Please contact staff.");
    }
  };

  const onError = (err: GeolocationPositionError) => {
    const msg = err.code === 1 ? "Location permission denied"
      : err.code === 2 ? "Position unavailable"
      : "Location request timed out";
    deny(msg);
  };

  const allow = (msg: string) => {
    setStatus("allowed");
    setMessage(msg);
    pushAllowed(true);                 // ← kirim & persist
  };

  const deny = (msg: string) => {
    setStatus("denied");
    setMessage(msg);
    pushAllowed(false);                // ← kirim & persist
  };

  function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
    const toRad = (v: number) => (v * Math.PI) / 180;
    const R = 6371_000;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2) ** 2;
    const c = 2 * Math.asin(Math.sqrt(a));
    return R * c;
  }

  const DebugInfo = () => showDebug ? (
    <span className="block mt-1 text-xs opacity-80">
      {distanceM !== null && <>Distance: {distanceM.toFixed(1)} m</>}{" "}
      {accuracyM !== null && <>| Accuracy: ±{Math.round(accuracyM)} m</>}{" "}
      | Base radius: {radiusM} m | Accuracy buffer ≤ {maxAccuracyBufferM} m
    </span>
  ) : null;

  if (status === "checking") {
    return (
      <Alert className={className}>
        <MapPin className="h-4 w-4" />
        <AlertDescription>Verifying location…</AlertDescription>
      </Alert>
    );
  }

  if (status === "allowed") {
    return (
      <Alert className={`border-success/50 bg-success/10 ${className}`}>
        <CheckCircle2 className="h-4 w-4 text-success" />
        <AlertDescription className="!text-black">
          <span className="block">{message}</span>
          <DebugInfo />
          <Button variant="ghost" size="sm" className="mt-2 px-2" onClick={startCheck}>
            <RefreshCw className="h-4 w-4 mr-1" /> Recheck
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant="destructive" className={className}>
      <XCircle className="h-4 w-4" />
      <AlertDescription>
        {message}. Orders can only be placed within the allowed area.
        <DebugInfo />
        <div className="mt-2 flex gap-2">
          <Button variant="ghost" size="sm" onClick={startCheck}>
            <RefreshCw className="h-4 w-4 mr-1" /> Try again
          </Button>
          <a
            href="https://support.google.com/chrome/answer/142065?hl=en&co=GENIE.Platform%3DDesktop"
            target="_blank"
            rel="noreferrer noopener"
            className="text-sm underline opacity-80"
          >
            How to enable location
          </a>
        </div>
      </AlertDescription>
    </Alert>
  );
};
