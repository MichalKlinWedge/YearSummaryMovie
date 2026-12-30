import { countryName } from '@film/core';
import { searchCities } from '@film/db';

import { requireUser } from '@/lib/server';

export async function GET(request: Request): Promise<Response> {
  await requireUser();
  const found = searchCities(new URL(request.url).searchParams.get('q')?.slice(0, 60) ?? '');
  return Response.json(found.map(({ name, country, lat, lng }) => ({ name, country, lat, lng, label: `${name}, ${countryName(country)}` })));
}
