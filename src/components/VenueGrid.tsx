import { useState, useEffect } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { BoldText } from './BoldText';
import { VenueCard, type Venue } from './VenueCard';
import { subsOf, sortVenues, visibleSubcategories, mergeOrder } from '../lib/venues';
import { todayName, type DayName } from '../lib/hours';

interface CategoryConfig {
  title: string;
  description: string;
  subcategories: { name: string; value: string }[];
}

interface Props {
  venues: Venue[];
  config: CategoryConfig;
  /** Venue ids in the order Ivan dragged them, from src/data/venue-order/<area>.json. */
  order?: string[];
  /** Optional per-type overrides, keyed by subcategory value. Empty or missing means inherit `order`. */
  orderBySub?: Record<string, string[]>;
  category: string;
  location: string;
  backHref: string;
  backLabel: string;
  bgGradient: string;
  /** Build-time flag (true on Netlify) so images go through the Netlify Image CDN. Pass the same value on server and client. */
  cdn?: boolean;
}

export default function VenueGrid({
  venues,
  config,
  order,
  orderBySub,
  category,
  location,
  backHref,
  backLabel,
  bgGradient,
  cdn = false,
}: Props) {
  const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
  const [activeSubcategory, setActiveSubcategory] = useState<string | null>(null);

  // Set after mount, never during render. The component is client:load, so it renders once on
  // the server too — reading the clock there would highlight the server's day and React would
  // report a hydration mismatch when the visitor's day differs.
  const [today, setToday] = useState<DayName | null>(null);
  useEffect(() => setToday(todayName()), []);

  const subOrder = config.subcategories.map((s) => s.value);
  const pills = visibleSubcategories(config.subcategories, venues);

  const base = activeSubcategory
    ? venues.filter((v) => subsOf(v).includes(activeSubcategory))
    : venues;

  // A type tab uses its own hand-dragged order when one exists, otherwise it inherits the
  // section order. Empty means inherit, so adding the per-type lists changed nothing on the
  // site until someone actually drags a venue inside one.
  //
  // mergeOrder keeps a type list as a prefix over the section order, so pinning one venue to a
  // tab does not unrank the rest of it.
  const activeOrder = mergeOrder(
    activeSubcategory ? orderBySub?.[activeSubcategory] : undefined,
    order ?? [],
  );

  const filteredVenues = sortVenues(base, subOrder, activeOrder);

  return (
    <div className={`min-h-screen bg-gradient-to-br ${bgGradient}`}>
      <div className="container mx-auto px-4 py-12">
        <a
          href={backHref}
          className="inline-flex items-center space-x-2 text-gray-600 hover:text-sunset-orange mb-6 font-semibold"
        >
          <ArrowLeft size={20} />
          <span>{backLabel}</span>
        </a>

        <div className="text-center mb-8">
          <h1 className="text-5xl md:text-6xl font-display font-bold text-gray-800 mb-4">
            {config.title}
          </h1>
          <p className="text-xl text-gray-600">{config.description}</p>
        </div>

        {/* A section with no types (BYOM) shows no tab row at all, not a lone All. */}
        {pills.length > 0 && (
          <div className="flex flex-wrap justify-center gap-3 mb-12">
            <button
              onClick={() => setActiveSubcategory(null)}
              className={`px-6 py-2 rounded-full font-semibold transition-all cursor-pointer ${
                !activeSubcategory
                  ? 'bg-gradient-tropical text-white shadow-lg'
                  : 'bg-white text-gray-700 hover:bg-gray-100'
              }`}
            >
              All
            </button>
            {pills.map((sub) => (
              <button
                key={sub.value}
                onClick={() => setActiveSubcategory(sub.value)}
                className={`px-6 py-2 rounded-full font-semibold transition-all cursor-pointer ${
                  activeSubcategory === sub.value
                    ? 'bg-gradient-tropical text-white shadow-lg'
                    : 'bg-white text-gray-700 hover:bg-gray-100'
                }`}
              >
                {sub.name}
              </button>
            ))}
          </div>
        )}

        {filteredVenues.length > 0 ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
            {filteredVenues.map((venue) => (
              <VenueCard
                key={venue.slug || venue.id}
                venue={venue}
                today={today}
                cdn={cdn}
                onMore={setSelectedVenue}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <p className="text-xl text-gray-600 mb-4">
              No venues found in this category yet.
            </p>
            <p className="text-gray-500">Check back soon for new additions!</p>
          </div>
        )}

        {selectedVenue && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center animate-fadeIn"
            onClick={() => setSelectedVenue(null)}
          >
            <div
              className="max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 relative mx-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelectedVenue(null)}
                className="absolute top-4 right-4 text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                <X size={22} />
              </button>

              <h2 className="font-display font-bold text-2xl text-gray-800 mb-3 pr-8">{selectedVenue.name}</h2>
              <p className="text-gray-600 whitespace-pre-line">
                <BoldText text={selectedVenue.moreInfo} />
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
