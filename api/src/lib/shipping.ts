/**
 * Bali GoSend Delivery Estimator (Biteship-ready adapter).
 * Origin: Louis-Aline Chocolatier, Jl. Perumahan Gg. Buana Permai No.8 Blk 2A,
 * Padangsambian, Denpasar Barat, Bali 80117 (-8.6656, 115.1932)
 */

export interface DeliverySettingsData {
  originAddress: string;
  originLat: number;
  originLng: number;
  openHourWita: number;
  closeHourWita: number;
  instantBaseIdr: number;
  instantPerKmIdr: number;
  samedayBaseIdr: number;
  samedayPerKmIdr: number;
  scheduledBufferPct: number;
  scheduledBufferMinIdr: number;
}

export interface BaliArea {
  id: string;
  name: string;
  regency: string;
  lat: number;
  lng: number;
}

export const BALI_AREAS: BaliArea[] = [
  { id: 'padangsambian', name: 'Padangsambian / Denpasar Barat', regency: 'Denpasar', lat: -8.6615, lng: 115.1912 },
  { id: 'denpasar-utara', name: 'Denpasar Utara (Gatsu / Peguyangan)', regency: 'Denpasar', lat: -8.6345, lng: 115.2145 },
  { id: 'denpasar-timur', name: 'Denpasar Timur (Renon / Kesiman)', regency: 'Denpasar', lat: -8.6691, lng: 115.2392 },
  { id: 'denpasar-selatan', name: 'Denpasar Selatan (Sesetan / Panjer)', regency: 'Denpasar', lat: -8.6982, lng: 115.2215 },
  { id: 'sanur', name: 'Sanur', regency: 'Denpasar', lat: -8.6938, lng: 115.2625 },
  { id: 'kerobokan', name: 'Kerobokan / Umalas', regency: 'Badung', lat: -8.6591, lng: 115.1585 },
  { id: 'seminyak', name: 'Seminyak / Petitenget', regency: 'Badung', lat: -8.6865, lng: 115.1589 },
  { id: 'legian-kuta', name: 'Legian / Kuta', regency: 'Badung', lat: -8.7185, lng: 115.1686 },
  { id: 'canggu', name: 'Canggu / Berawa / Batu Bolong', regency: 'Badung', lat: -8.6478, lng: 115.1385 },
  { id: 'pererenan', name: 'Pererenan / Seseh', regency: 'Badung', lat: -8.6382, lng: 115.1205 },
  { id: 'jimbaran', name: 'Jimbaran / Kedonganan', regency: 'Badung', lat: -8.7892, lng: 115.1681 },
  { id: 'nusa-dua', name: 'Nusa Dua / Benoa', regency: 'Badung', lat: -8.8005, lng: 115.2289 },
  { id: 'uluwatu', name: 'Uluwatu / Ungasan', regency: 'Badung', lat: -8.8291, lng: 115.1318 },
  { id: 'ubud', name: 'Ubud Center / Sayan', regency: 'Gianyar', lat: -8.5069, lng: 115.2625 },
  { id: 'gianyar', name: 'Gianyar / Sukawati', regency: 'Gianyar', lat: -8.5695, lng: 115.2862 },
];

export const DELIVERY_TIME_SLOTS = [
  '09:00 to 11:00 WITA',
  '11:00 to 13:00 WITA',
  '13:00 to 15:00 WITA',
  '15:00 to 17:00 WITA',
  '17:00 to 19:00 WITA',
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateRoadDistanceKm(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number
): number {
  const straight = haversineKm(originLat, originLng, destLat, destLng);
  // Bali road network detour factor ~1.35x, minimum 1.2 km
  return Math.max(1.2, Math.round(straight * 1.35 * 10) / 10);
}

export interface ShippingQuoteOption {
  method: 'gosend_instant' | 'gosend_sameday' | 'arrange_own_gosend' | 'self_pickup';
  label: string;
  subtitle: string;
  eta: string;
  distanceKm: number;
  baseFeeIdr: number;
  bufferIdr: number;
  totalFeeIdr: number;
  recommended?: boolean;
  advisory?: string;
  available: boolean;
}

export function computeShippingQuotes(
  settings: DeliverySettingsData,
  params: { areaId?: string; lat?: number; lng?: number; isScheduled?: boolean }
): { areaName: string; lat: number; lng: number; distanceKm: number; options: ShippingQuoteOption[] } {
  const area = BALI_AREAS.find((a) => a.id === params.areaId) || BALI_AREAS[6]; // default Seminyak
  const lat = typeof params.lat === 'number' && !Number.isNaN(params.lat) ? params.lat : area.lat;
  const lng = typeof params.lng === 'number' && !Number.isNaN(params.lng) ? params.lng : area.lng;
  const distanceKm = estimateRoadDistanceKm(settings.originLat, settings.originLng, lat, lng);
  const isScheduled = params.isScheduled !== false; // default true for scheduled chocolate orders

  // GoSend Instant (0-4km base + per km beyond 4km, rounded to nearest 1,000)
  const extraInstantKm = Math.max(0, distanceKm - 4);
  const instantBase = Math.round((settings.instantBaseIdr + extraInstantKm * settings.instantPerKmIdr) / 1000) * 1000;
  const instantBuffer = isScheduled
    ? Math.max(
        settings.scheduledBufferMinIdr,
        Math.round((instantBase * (settings.scheduledBufferPct / 100)) / 1000) * 1000
      )
    : 0;

  // GoSend Same-Day (capped at 25km)
  const samedayAvailable = distanceKm <= 25;
  const extraSamedayKm = Math.max(0, distanceKm - 4);
  const samedayBase = Math.round((settings.samedayBaseIdr + extraSamedayKm * settings.samedayPerKmIdr) / 1000) * 1000;
  const samedayBuffer = isScheduled
    ? Math.max(
        settings.scheduledBufferMinIdr,
        Math.round((samedayBase * (settings.scheduledBufferPct / 100)) / 1000) * 1000
      )
    : 0;

  return {
    areaName: area.name,
    lat,
    lng,
    distanceKm,
    options: [
      {
        method: 'gosend_instant',
        label: 'GoSend Instant (Arranged by Louis-Aline)',
        subtitle: `~${distanceKm} km from Padangsambian, includes scheduled surge buffer`,
        eta: '30 to 60 mins once dispatched',
        distanceKm,
        baseFeeIdr: instantBase,
        bufferIdr: instantBuffer,
        totalFeeIdr: instantBase + instantBuffer,
        recommended: true,
        advisory: 'Best for keeping artisan pralines & Nama chocolate chilled in Bali weather.',
        available: distanceKm <= 40,
      },
      {
        method: 'gosend_sameday',
        label: 'GoSend Same-Day (Arranged by Louis-Aline)',
        subtitle: samedayAvailable
          ? `~${distanceKm} km, economical multi-drop courier + scheduled buffer`
          : 'Unavailable beyond 25 km from Denpasar Barat',
        eta: '3 to 6 hours once dispatched',
        distanceKm,
        baseFeeIdr: samedayBase,
        bufferIdr: samedayBuffer,
        totalFeeIdr: samedayBase + samedayBuffer,
        advisory: 'Note: Instant is strongly recommended for Nama Chocolate & warm afternoons.',
        available: samedayAvailable,
      },
      {
        method: 'arrange_own_gosend',
        label: 'Arrange Your Own GoSend / GrabExpress',
        subtitle: 'Book your own courier once notified Ready, pickup at Padangsambian',
        eta: 'You control dispatch time (09:00 to 19:00 WITA)',
        distanceKm,
        baseFeeIdr: 0,
        bufferIdr: 0,
        totalFeeIdr: 0,
        available: true,
      },
      {
        method: 'self_pickup',
        label: 'Self-Pickup at Louis-Aline Kitchen',
        subtitle: 'Jl. Perumahan Gg. Buana Permai No.8 Blk 2A, Padangsambian, Denpasar Barat',
        eta: 'Pickup window 09:00 to 19:00 WITA',
        distanceKm: 0,
        baseFeeIdr: 0,
        bufferIdr: 0,
        totalFeeIdr: 0,
        available: true,
      },
    ],
  };
}
