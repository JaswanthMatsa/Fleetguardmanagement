// High-Performance Map & GIS Configuration
// Restores the previous sleek Dark Tactical map, Voyager Streets, Satellite, and OpenStreetMap

export const MAPTILER_API_KEY = import.meta.env.VITE_MAPTILER_API_KEY || '';

export const isMapTilerConfigured = (): boolean => {
  return typeof MAPTILER_API_KEY === 'string' && MAPTILER_API_KEY.trim().length > 0 && MAPTILER_API_KEY !== 'YOUR_MAPTILER_KEY';
};

// 1. Sleek Dark Tactical Base Map (CartoDB Dark Matter) — Fits FleetGuard Dark Cockpit UI
export const DARK_TACTICAL_STYLE = {
  version: 8,
  sources: {
    'carto-dark': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'
      ],
      tileSize: 256,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    }
  },
  layers: [
    {
      id: 'carto-dark-layer',
      type: 'raster',
      source: 'carto-dark',
      minzoom: 0,
      maxzoom: 20
    }
  ]
};

// 2. High-Contrast Voyager Navigation Streets
export const VOYAGER_STREETS_STYLE = {
  version: 8,
  sources: {
    'carto-voyager': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png'
      ],
      tileSize: 256,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    }
  },
  layers: [
    {
      id: 'carto-voyager-layer',
      type: 'raster',
      source: 'carto-voyager',
      minzoom: 0,
      maxzoom: 20
    }
  ]
};

// 3. High-Resolution Satellite Imagery (ESRI World Imagery)
export const SATELLITE_STYLE = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      ],
      tileSize: 256,
      attribution: 'Tiles &copy; Esri &mdash; DigitalGlobe, GeoEye, Earthstar Geographics'
    }
  },
  layers: [
    {
      id: 'esri-satellite-layer',
      type: 'raster',
      source: 'esri-satellite',
      minzoom: 0,
      maxzoom: 19
    }
  ]
};

// 4. OpenStreetMap Standard
export const OPENSTREETMAP_STANDARD_STYLE = {
  version: 8,
  sources: {
    'osm-standard': {
      type: 'raster',
      tiles: [
        'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'
      ],
      tileSize: 256,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }
  },
  layers: [
    {
      id: 'osm-standard-layer',
      type: 'raster',
      source: 'osm-standard',
      minzoom: 0,
      maxzoom: 19
    }
  ]
};

export type MapStyleType = 'dark' | 'streets' | 'satellite' | 'osm';

export const getMapStyle = (type: MapStyleType): any => {
  const key = MAPTILER_API_KEY;
  const hasKey = isMapTilerConfigured();

  if (!hasKey) {
    switch (type) {
      case 'streets':
        return VOYAGER_STREETS_STYLE;
      case 'satellite':
        return SATELLITE_STYLE;
      case 'osm':
        return OPENSTREETMAP_STANDARD_STYLE;
      case 'dark':
      default:
        return DARK_TACTICAL_STYLE;
    }
  }

  switch (type) {
    case 'satellite':
      return `https://api.maptiler.com/maps/satellite/style.json?key=${key}`;
    case 'streets':
      return `https://api.maptiler.com/maps/streets-v2/style.json?key=${key}`;
    case 'osm':
      return OPENSTREETMAP_STANDARD_STYLE;
    case 'dark':
    default:
      return `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=${key}`;
  }
};
