export function serviceNameMap(services) {
  return new Map((services ?? []).map((service) => [service.slug, service.name]));
}

export function serviceNamesOf(salon, services) {
  const map = serviceNameMap(services);
  return (salon?.services ?? []).map((slug) => map.get(slug) ?? slug);
}

export function featuredSalons(salons, count = 3) {
  const list = salons ?? [];
  const marked = list.filter((salon) => salon.featured);
  return (marked.length ? marked : list).slice(0, count);
}
