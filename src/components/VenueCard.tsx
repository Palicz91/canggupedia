import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { toHref } from '../lib/links';
import { cdnImage } from '../lib/images';
import { parseOpeningHours, type DayName } from '../lib/hours';
import { BoldText } from './BoldText';

function InstagramIcon({ size = 16 }: { size?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5"/>
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>
    </svg>
  );
}

const PLACEHOLDER_LOGO = '/images/pediafamlogo.webp';

function VenueImage({
  src,
  alt,
  className,
  width,
  cdn = false,
  zoom = false,
}: {
  width: number;
  cdn?: boolean;
  /** Wrap the picture in a button that opens it whole in the site's lightbox (ImageZoom.astro). */
  zoom?: boolean;
  src?: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  const usable = Boolean(src && src.trim()) && !failed;

  if (!usable) {
    return (
      <div
        className="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-100 to-orange-100"
        role="img"
        aria-label={`${alt} — no photo yet`}
      >
        <img src={PLACEHOLDER_LOGO} alt="" className="w-24 max-w-[60%] opacity-40" />
      </div>
    );
  }

  const img = (
    <img
      src={cdnImage(src, width, cdn)}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
  if (!zoom) return img;
  return (
    <button
      type="button"
      className="image-zoom block w-full h-full cursor-zoom-in"
      data-zoom={cdnImage(src, 1200, cdn)}
      aria-label={`Show the full picture: ${alt}`}
    >
      {img}
    </button>
  );
}

export interface Venue {
  id: string;
  slug?: string;
  name: string;
  description: string;
  /** Ivan's extra text (an event, a promotion). Only this opens behind MORE. */
  moreInfo?: string;
  imageUrl?: string;
  category: string;
  subcategory: string | string[];
  location: string;
  googleMapsUrl: string;
  instagramUrl: string;
  openingHours?: string;
  priceRange?: string;
  featured?: boolean;
  discountCode?: string;
  note?: string;
  tableBookingUrl?: string;
  guestlistUrl?: string;
  ticketUrl?: string;
}

interface VenueCardProps {
  venue: Venue;
  /** The visitor's day, bold in the hours table. Null on the server and in the first render. */
  today: DayName | null;
  cdn?: boolean;
  onMore: (venue: Venue) => void;
}

/**
 * One venue on a section page. Everything about the place is on the card, the way What's On does it
 * (Ivan, 2026-12-22: "when they open the section it's already all details about the place"). MORE
 * shows only when Ivan wrote something in More info, and opens just that.
 */
export function VenueCard({ venue, today, cdn = false, onMore }: VenueCardProps) {
  const hoursByDay = parseOpeningHours(venue.openingHours);
  const mapsHref = toHref(venue.googleMapsUrl);
  const instagramHref = toHref(venue.instagramUrl, 'instagram');
  const bookingLinks = [
    { label: 'Table Booking', href: toHref(venue.tableBookingUrl), colour: 'bg-emerald-500 hover:bg-emerald-600' },
    { label: 'Guestlist', href: toHref(venue.guestlistUrl), colour: 'bg-blue-500 hover:bg-blue-600' },
    { label: 'Ticket', href: toHref(venue.ticketUrl), colour: 'bg-purple-500 hover:bg-purple-600' },
  ].filter((link) => link.href);

  return (
    <div className="bg-white rounded-2xl shadow-lg overflow-hidden card-hover">
      <div className="relative h-48">
        <VenueImage
          key={venue.imageUrl || 'none'}
          src={venue.imageUrl}
          width={800}
          cdn={cdn}
          zoom
          alt={venue.name}
          className="w-full h-full object-cover"
        />
        {venue.featured && (
          <div className="absolute top-4 right-4 bg-gradient-tropical text-white px-3 py-1 rounded-full text-sm font-bold">
            Our Top Pick
          </div>
        )}
      </div>
      <div className="p-6">
        <h3 className="font-display font-bold text-2xl text-gray-800 mb-2">{venue.name}</h3>
        <p className="text-gray-600 mb-6 whitespace-pre-line">
          <BoldText text={venue.description} />
        </p>

        {(venue.openingHours || venue.priceRange) && (
          <div className="bg-gray-50 rounded-xl p-4 mb-4 text-sm text-gray-700">
            {hoursByDay ? (
              <div className={venue.priceRange ? 'mb-3' : ''}>
                <p className="font-semibold text-gray-800 mb-1">Opening Hours</p>
                <dl>
                  {hoursByDay.map(({ day, hours }) => (
                    <div
                      key={day}
                      className={`flex justify-between gap-6 py-0.5 ${
                        day === today ? 'font-semibold text-gray-900' : ''
                      }`}
                    >
                      <dt>{day}</dt>
                      <dd className="text-right">{hours}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : (
              venue.openingHours && (
                <p className={`whitespace-pre-line ${venue.priceRange ? 'mb-2' : ''}`}>
                  <span className="font-semibold text-gray-800">Opening Hours: </span>
                  {venue.openingHours}
                </p>
              )
            )}
            {venue.priceRange && (
              <p>
                <span className="font-semibold text-gray-800">Price Range: </span>
                {venue.priceRange}
              </p>
            )}
          </div>
        )}

        {venue.note && (
          <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-xl p-4 mb-4 whitespace-pre-line">
            <strong>Note: <BoldText text={venue.note} /></strong>
          </div>
        )}

        {venue.discountCode && (
          <p className="text-gray-800 font-bold mb-4">TICKETS DISCOUNT CODE: {venue.discountCode}</p>
        )}

        <div className="flex space-x-2 mb-2">
          {mapsHref && (
            <a
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center space-x-2 bg-sunset-orange text-white py-2 px-4 rounded-xl hover:bg-sunset-coral transition-colors font-semibold"
            >
              <MapPin size={16} />
              <span>Map</span>
            </a>
          )}
          {instagramHref && (
            <a
              href={instagramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center space-x-2 bg-pink-500 text-white py-2 px-4 rounded-xl hover:bg-pink-600 transition-colors font-semibold"
            >
              <InstagramIcon size={16} />
              <span>IG</span>
            </a>
          )}
        </div>

        {bookingLinks.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {bookingLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex-1 text-center whitespace-nowrap text-white py-2 px-3 rounded-xl font-semibold transition-colors ${link.colour}`}
              >
                {link.label}
              </a>
            ))}
          </div>
        )}

        {venue.moreInfo?.trim() && (
          <button
            type="button"
            onClick={() => onMore(venue)}
            className="bg-gray-200 text-gray-700 py-2 px-4 rounded-xl font-semibold hover:bg-gray-300 transition w-full mt-2 cursor-pointer"
          >
            MORE
          </button>
        )}
      </div>
    </div>
  );
}
