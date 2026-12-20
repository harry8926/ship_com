// map with an optional region the map is locked to
// region: {n, s, e, w} in degrees; stored in prefs "map_region" (per user, or default for all users)
const regionBounds = (r) =>
  r && Number.isFinite(r.n) && Number.isFinite(r.s) && Number.isFinite(r.e) && Number.isFinite(r.w) && r.n > r.s && r.e > r.w
    ? L.latLngBounds([r.s, r.w], [r.n, r.e])
    : null;
function applyRegion(map, region) {
  const st = map._region || (map._region = {});
  if (st.mask) {
    st.mask.remove();
    st.mask = null;
  }
  if (st.frame) {
    st.frame.remove();
    st.frame = null;
  }
  if (st.onResize) {
    map.off('resize', st.onResize);
    st.onResize = null;
  }
  const b = regionBounds(region);
  st.bounds = b;
  if (!b) {
    map.setMaxBounds(null);
    map.setMinZoom(2);
    return null;
  }
  // shade everything outside the region
  const world = [
    [-89.9, -539.9],
    [89.9, -539.9],
    [89.9, 539.9],
    [-89.9, 539.9],
  ];
  const hole = [
    [b.getSouth(), b.getWest()],
    [b.getNorth(), b.getWest()],
    [b.getNorth(), b.getEast()],
    [b.getSouth(), b.getEast()],
  ];
  st.mask = L.polygon([world, hole], { stroke: false, fillColor: '#0b1320', fillOpacity: 0.45, interactive: false }).addTo(map);
  st.frame = L.rectangle(b, {
    color: getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#4f6bed',
    weight: 2,
    fill: false,
    interactive: false,
  }).addTo(map);
  const limit = () => {
    map.setMinZoom(Math.max(1, map.getBoundsZoom(b, false)));
    map.setMaxBounds(b.pad(0.02));
  };
  map.options.maxBoundsViscosity = 1.0;
  limit();
  st.onResize = limit;
  map.on('resize', st.onResize);
  return b;
}

export { regionBounds, applyRegion };
