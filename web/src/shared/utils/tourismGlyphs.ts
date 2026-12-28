/**
 * Icons for the kinds of travel spending (core/spending/tourism.ts). Kinds that match a category of the
 * app use that category's icon; the rest are line icons in the same style (Lucide, ISC; the burger and
 * the scooter are drawn here).
 */
import { CATEGORY_GLYPHS } from "@/shared/utils/categoryGlyphs";

type Glyph = { svg: string; color: string };

const TRANSPORT_COLOR = CATEGORY_GLYPHS.Transport.color;
const FOOD_COLOR = CATEGORY_GLYPHS["Eating out"].color;

export const TOURISM_GLYPHS: Record<string, Glyph> = {
  Accommodation: {
    svg: '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8" /> <path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" /> <path d="M12 4v6" /> <path d="M2 18h20" />',
    color: CATEGORY_GLYPHS.Housing.color,
  },
  Transport: CATEGORY_GLYPHS.Transport,
  Flights: CATEGORY_GLYPHS.Tourism,
  Trains: {
    svg: '<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1" /> <path d="m9 15-1-1" /> <path d="m15 15 1-1" /> <path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z" /> <path d="m8 19-2 3" /> <path d="m16 19 2 3" />',
    color: TRANSPORT_COLOR,
  },
  "City transport": {
    svg: '<path d="M8 6v6" /> <path d="M15 6v6" /> <path d="M2 12h19.6" /> <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" /> <circle cx="7" cy="18" r="2" /> <path d="M9 18h5" /> <circle cx="16" cy="18" r="2" />',
    color: TRANSPORT_COLOR,
  },
  Scooters: {
    svg: '<circle cx="5" cy="18" r="2" /> <circle cx="19" cy="18" r="2" /> <path d="M7 18h7c.4-3 1.6-4.8 3.6-5.7" /> <path d="M12.5 4H16l2.6 12" />',
    color: TRANSPORT_COLOR,
  },
  Food: CATEGORY_GLYPHS["Eating out"],
  Coffee: CATEGORY_GLYPHS.Coffee,
  "Fast food": {
    svg: '<path d="M4 11a8 6.5 0 0 1 16 0Z" /> <path d="M3 15h18" /> <path d="M5 19h14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" />',
    color: FOOD_COLOR,
  },
  Aperitivo: {
    svg: '<path d="M8 22h8" /> <path d="M7 10h10" /> <path d="M12 15v7" /> <path d="M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z" />',
    color: FOOD_COLOR,
  },
  Restaurant: CATEGORY_GLYPHS["Eating out"],
  Groceries: CATEGORY_GLYPHS.Groceries,
  Shopping: {
    svg: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /> <path d="M3 6h18" /> <path d="M16 10a4 4 0 0 1-8 0" />',
    color: CATEGORY_GLYPHS.Clothes.color,
  },
  Connectivity: CATEGORY_GLYPHS["Mobile phone"],
  Entertainment: CATEGORY_GLYPHS["Leisure & Entertainment"],
  Other: CATEGORY_GLYPHS.Other,
};
