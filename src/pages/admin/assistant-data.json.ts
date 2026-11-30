import type { APIRoute } from 'astro';
import guide from '../../../docs/ivan-guide.md?raw';

/**
 * What the admin help chat needs besides the data files it reads fresh from GitHub: Ivan's guide and
 * a flat list of venues (the venue files themselves are one per venue, too many to fetch one by
 * one). It is all public listing data, so the endpoint is public. Built at deploy time, so a venue
 * added a minute ago is missing until the build is live; the chat fetches the file of any venue it
 * changes fresh anyway.
 */
const modules = import.meta.glob('../../data/venues/**/*.json', { eager: true, import: 'default' });

interface VenueFile {
  id?: string;
  name?: string;
  location?: string;
  category?: string;
  subcategory?: string | string[];
  featured?: boolean;
}

const venues = Object.entries(modules).map(([path, mod]) => {
  const v = mod as VenueFile;
  const slug = path.split('/').pop()!.replace(/\.json$/, '');
  return {
    id: v.id || slug,
    name: v.name || slug,
    location: v.location || '',
    category: v.category || path.split('/').slice(-2, -1)[0],
    subcategory: Array.isArray(v.subcategory) ? v.subcategory : v.subcategory ? [v.subcategory] : [],
    featured: !!v.featured,
  };
});

export const GET: APIRoute = () =>
  new Response(JSON.stringify({ guide, venues }), { headers: { 'Content-Type': 'application/json' } });
