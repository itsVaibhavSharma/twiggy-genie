/** Vocabulary shared by server and browser. No server-only imports here. */

export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const DIET_LABELS: Record<Diet, string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-vegetarian',
};

export const ALLERGENS = ['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  dairy: 'Dairy',
  gluten: 'Gluten',
  soy: 'Soy',
  peanut: 'Peanut',
  tree_nut: 'Tree nuts',
  egg: 'Egg',
  shellfish: 'Shellfish',
};

export function allergenLabel(value: string): string {
  return ALLERGEN_LABELS[value as Allergen] ?? value.replaceAll('_', ' ');
}

export const CUISINES = [
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
] as const;
export type Cuisine = (typeof CUISINES)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Restaurant accepted',
  PREPARING: 'Being prepared',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export type VegType = 'veg' | 'egg' | 'nonveg';

export function rupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export interface Area {
  name: string;
  lat: number;
  lng: number;
}

/** The six cities Twiggy serves. The first area is the city centre, used when only a city is known. */
export const CITIES = {
  Bengaluru: [
    { name: 'MG Road', lat: 12.9756, lng: 77.6068 },
    { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
    { name: 'Indiranagar', lat: 12.9719, lng: 77.6412 },
    { name: 'Jayanagar', lat: 12.9299, lng: 77.5826 },
    { name: 'Malleshwaram', lat: 13.0031, lng: 77.5643 },
    { name: 'HSR Layout', lat: 12.9116, lng: 77.6389 },
  ],
  Mumbai: [
    { name: 'Bandra', lat: 19.0596, lng: 72.8295 },
    { name: 'Dadar', lat: 19.0178, lng: 72.8478 },
    { name: 'Andheri', lat: 19.1136, lng: 72.8697 },
    { name: 'Powai', lat: 19.1176, lng: 72.906 },
    { name: 'Kurla', lat: 19.0726, lng: 72.8845 },
    { name: 'Lower Parel', lat: 18.9977, lng: 72.8376 },
  ],
  Delhi: [
    { name: 'Connaught Place', lat: 28.6315, lng: 77.2167 },
    { name: 'Karol Bagh', lat: 28.6514, lng: 77.1907 },
    { name: 'Hauz Khas', lat: 28.5494, lng: 77.2001 },
    { name: 'Lajpat Nagar', lat: 28.5677, lng: 77.2433 },
    { name: 'Rajouri Garden', lat: 28.6415, lng: 77.1209 },
    { name: 'Vasant Kunj', lat: 28.5293, lng: 77.1517 },
  ],
  Hyderabad: [
    { name: 'Abids', lat: 17.3924, lng: 78.4747 },
    { name: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
    { name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
    { name: 'Charminar', lat: 17.3616, lng: 78.4747 },
    { name: 'Jubilee Hills', lat: 17.4326, lng: 78.4071 },
    { name: 'LB Nagar', lat: 17.3457, lng: 78.5522 },
  ],
  Chennai: [
    { name: 'Egmore', lat: 13.0732, lng: 80.2609 },
    { name: 'T. Nagar', lat: 13.0418, lng: 80.2341 },
    { name: 'Mylapore', lat: 13.0368, lng: 80.2676 },
    { name: 'Anna Nagar', lat: 13.085, lng: 80.2101 },
    { name: 'Adyar', lat: 13.0012, lng: 80.2565 },
    { name: 'Perambur', lat: 13.1143, lng: 80.2329 },
  ],
  Pune: [
    { name: 'Shivajinagar', lat: 18.5308, lng: 73.8475 },
    { name: 'Koregaon Park', lat: 18.5362, lng: 73.894 },
    { name: 'Kothrud', lat: 18.5074, lng: 73.8077 },
    { name: 'Viman Nagar', lat: 18.5679, lng: 73.9143 },
    { name: 'Hadapsar', lat: 18.5089, lng: 73.926 },
    { name: 'Swargate', lat: 18.5018, lng: 73.8636 },
  ],
} as const satisfies Record<string, readonly Area[]>;

export type City = keyof typeof CITIES;
export const CITY_NAMES = Object.keys(CITIES) as City[];

export function cityCentre(city: City): Area {
  return CITIES[city][0];
}
