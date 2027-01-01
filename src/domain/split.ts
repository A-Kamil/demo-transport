/**
 * Répartit une journée entre livreurs et magasins quand seuls les deux totaux sont connus.
 * Les totaux par livreur et par magasin sont respectés exactement ; le croisement des deux est une hypothèse :
 * chacun livre d'abord son magasin habituel, puis les plus gros restes se complètent.
 * Rend, pour chaque magasin, le livreur de chaque commande.
 */
export function splitDay(drivers: Record<string, number>, stores: Record<string, number>, homeOf: (driverId: string) => string | undefined): Map<string, string[]> {
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  if (sum(drivers) !== sum(stores)) throw new Error('Les totaux par livreur et par magasin sont différents.');
  const left = { ...drivers }, need = { ...stores };
  const out = new Map<string, string[]>(Object.keys(stores).map((id) => [id, []]));
  const give = (driverId: string, storeId: string) => {
    const n = Math.min(left[driverId], need[storeId]);
    out.get(storeId)!.push(...Array<string>(n).fill(driverId));
    left[driverId] -= n;
    need[storeId] -= n;
  };
  for (const id of Object.keys(left)) { const home = homeOf(id); if (home && need[home]) give(id, home); }
  const biggest = (o: Record<string, number>) => Object.keys(o).reduce((a, b) => (o[b] > o[a] ? b : a));
  while (sum(left) > 0) give(biggest(left), biggest(need));
  return out;
}
