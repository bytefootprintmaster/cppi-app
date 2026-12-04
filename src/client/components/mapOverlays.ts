/**
 * Municipal open GIS layers drawn live from each town's public ArcGIS services.
 * The portal reads them directly rather than importing snapshots: the services
 * send `application/geo+json` with CORS enabled, so MapLibre can query them from
 * the browser and the map is never out of date. Oshawa is the exception — its
 * zoning arrives as a plain GeoJSON file the Town supplied, served as a static
 * asset beside the Ajax wards.
 *
 * One pack per municipality. The map shows the pack that matches a project's
 * town, so Ajax wards never draw over a Barrie job and vice versa.
 *
 * Each layer is one switchable overlay. `bbox` marks the layers with too many
 * features to hold in the browser (address points, pipe runs) — those are queried
 * for the visible extent only, and `minZoom` keeps them off until the user is
 * zoomed in far enough for them to read.
 */

export type PlaceKey =
  | 'ajax'
  | 'barrie'
  | 'milton'
  | 'cambridge'
  | 'oshawa'
  // Durham Region's other lower-tier towns.
  | 'whitby'
  | 'pickering'
  | 'clarington'
  // Halton Region.
  | 'burlington'
  | 'oakville'
  | 'halton-hills'
  // Waterloo Region.
  | 'kitchener'
  | 'waterloo'
  // Simcoe County / adjacent.
  | 'innisfil'
  | 'new-tecumseth'
  | 'orillia'
  | 'wasaga-beach'

export const OVERLAY_GROUPS = ['Planning', 'Parks & trails', 'Infrastructure', 'Context'] as const
export type OverlayGroup = (typeof OVERLAY_GROUPS)[number]

export interface OverlayLayerConfig {
  /** Source and layer id base; the renderer appends `-fill`/`-line`/`-circle`/`-label`. */
  id: string
  group: OverlayGroup
  /** Toggle label. */
  label: string
  kind: 'fill' | 'line' | 'circle'
  color: string
  /**
   * An ArcGIS layer's `.../MapServer/<n>` endpoint (the renderer appends
   * `/query`), or — when `static` is set — the path to a served GeoJSON file.
   */
  url: string
  /** The `url` is a plain GeoJSON file, not an ArcGIS query endpoint. */
  static?: boolean
  /** Feature id property for hover state; ArcGIS results id themselves. */
  promoteId?: string
  /** Property to label with; the label layer is only drawn above `labelMinZoom`. */
  labelField?: string
  labelMinZoom?: number
  /** Layer stays hidden (and unqueried) below this zoom. */
  minZoom?: number
  /** Query only the visible extent, refreshing as the map moves. */
  bbox?: boolean
  /** Switched on when the map first shows this municipality. */
  defaultOn?: boolean
  /** Dashed stroke, in line-widths. */
  dash?: number[]
  /** Point radius, in pixels. */
  radius?: number
  fillOpacity?: number
}

export interface OverlayPack {
  /** Extent in WGS84, used to frame an empty project map. */
  bounds: [[number, number], [number, number]]
  layers: OverlayLayerConfig[]
}

/** The Town of Ajax's published layers, all under one MapServer. */
const AJAX = 'https://ajaxmaps.ajax.ca/gisernie/rest/services/Public/Ajax_Open_Data/MapServer'

/** The City of Barrie's published layers, split across themed services. */
const BARRIE = 'https://gispublic.barrie.ca/arcgis/rest/services/Open_Data'

/** The Town of Milton's published layers, all under one ArcGIS Server. */
const MILTON = 'https://api.milton.ca/arcgis/rest/services'

/** Cambridge's layers: the City's own server, plus hosted services on ArcGIS Online. */
const CAMBRIDGE = 'https://maps.cambridge.ca/arcgispub03/rest/services'
const CAMBRIDGE_HOST = 'https://services5.arcgis.com/LTaPSxJTf948f8sm/arcgis/rest/services'

/**
 * The rest of Durham Region. Whitby's and Pickering's layers live on ArcGIS
 * Online (Whitby has no public zoning service at all), Clarington's on its own
 * hosted org. Ajax, Oshawa and Durham's regional records are covered elsewhere.
 */
const WHITBY = 'https://services5.arcgis.com/ATdLnvuMRJk8AGkQ/arcgis/rest/services'
const PICKERING = 'https://services8.arcgis.com/PE9fNg6S0CDTs96v/arcgis/rest/services/OpenData/FeatureServer'
const PICKERING_ZONING =
  'https://services3.arcgis.com/0o8QNvTvT8ZVNsRw/arcgis/rest/services/City_of_Pickering_Draft_Zoning_Bylaw/FeatureServer'
const PICKERING_ROADS = 'https://maps.pickering.ca/arcgisinter/rest/services/public/General_Map_Public/MapServer'
const CLARINGTON = 'https://services6.arcgis.com/rtNHzl5XDmZaetYm/arcgis/rest/services'

/** Halton Region's towns. */
const BURLINGTON = 'https://mapping.burlington.ca/arcgisweb/rest/services/COB'
const OAKVILLE = 'https://maps.oakville.ca/oakgis/rest/services/SBS'
const HALTON_HILLS = 'https://map.haltonhills.ca/awse/rest/services'

/**
 * Waterloo Region's cities. Kitchener serves a clean zoning layer off its own
 * mobile server; Waterloo publishes no public zoning service, so its pack is
 * context only.
 */
const KITCHENER = 'https://opmobile.kitchener.ca/mobile/rest/services'
const KITCHENER_HOST = 'https://services1.arcgis.com/qAo1OsXi67t7XgmS/arcgis/rest/services'
const WATERLOO = 'https://services.arcgis.com/ZpeBVw5o1kjit7LT/arcgis/rest/services'

/** Simcoe County's lower-tier towns, all served off the County's ArcGIS host. */
const SIMCOE = 'https://maps.simcoe.ca/arcgis/rest/services'

export const OVERLAY_PACKS: Record<PlaceKey, OverlayPack> = {
  ajax: {
    // The Town's extent, so an empty Ajax map frames it.
    bounds: [
      [-79.0909, 43.8147],
      [-78.9678, 43.9237]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'ajax-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${AJAX}/16`, // Zoning (1,053 polygons)
        labelField: 'ZONE_',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },
      {
        id: 'ajax-op-landuse',
        group: 'Planning',
        label: 'Official Plan land use',
        kind: 'fill',
        color: '#a21caf',
        url: `${AJAX}/15`, // Official Plan Land Use designations (356)
        labelField: 'OP_DESIG',
        labelMinZoom: 13,
        fillOpacity: 0.2
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'ajax-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${AJAX}/22`, // Ajax Parks (132)
        labelField: 'NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },
      {
        id: 'ajax-trails',
        group: 'Parks & trails',
        label: 'Trails',
        kind: 'line',
        color: '#65a30d',
        url: `${AJAX}/14`, // Ajax Recreational Trails (645)
        labelField: 'NAME',
        labelMinZoom: 15,
        dash: [2, 1.4]
      },
      {
        id: 'ajax-waterbodies',
        group: 'Parks & trails',
        label: 'Waterbodies',
        kind: 'line',
        color: '#0284c7',
        url: `${AJAX}/13` // Waterbodies (3,150)
      },

      /* ---------------------------- infrastructure ---------------------------- */
      {
        id: 'ajax-swm-ponds',
        group: 'Infrastructure',
        label: 'Stormwater ponds',
        kind: 'fill',
        color: '#0d9488',
        url: `${AJAX}/20`, // Storm Water Management Pond (65)
        labelField: 'POND_NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3
      },
      {
        id: 'ajax-town-facilities',
        group: 'Infrastructure',
        label: 'Town facilities',
        kind: 'fill',
        color: '#0e7490',
        url: `${AJAX}/21`, // Town Facilities (56)
        labelField: 'NAME',
        labelMinZoom: 14,
        fillOpacity: 0.28
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'ajax-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${AJAX}/10`, // Ajax Address Points (38,444)
        labelField: 'ADDRESS',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      },
      {
        id: 'ajax-heritage',
        group: 'Context',
        label: 'Heritage inventory',
        kind: 'circle',
        color: '#be185d',
        url: `${AJAX}/2`, // Heritage Inventory (257)
        labelField: 'ADDRESS',
        labelMinZoom: 15,
        radius: 4
      },
      {
        id: 'ajax-cultural',
        group: 'Context',
        label: 'Cultural inventory',
        kind: 'circle',
        color: '#9333ea',
        url: `${AJAX}/0`, // Cultural Inventory (254)
        labelField: 'NAME',
        labelMinZoom: 15,
        radius: 4
      }
    ]
  },

  barrie: {
    // The City's extent, so an empty Barrie map frames it.
    bounds: [
      [-79.7607, 44.2921],
      [-79.5835, 44.4509]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'barrie-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${BARRIE}/Planning/MapServer/0`, // In Force Zoning By-Law (4,330)
        labelField: 'LABEL',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },
      {
        id: 'barrie-op-landuse',
        group: 'Planning',
        label: 'Official Plan land use',
        kind: 'fill',
        color: '#a21caf',
        url: `${BARRIE}/LandUsePlanning_OfficialPlan/MapServer/10`, // Land Use (2,233)
        labelField: 'LABEL',
        labelMinZoom: 13,
        fillOpacity: 0.2
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'barrie-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${BARRIE}/FacilitiesStreets/MapServer/32`, // Park parcels (140)
        labelField: 'NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },
      {
        id: 'barrie-trails',
        group: 'Parks & trails',
        label: 'Trails',
        kind: 'line',
        color: '#65a30d',
        url: `${BARRIE}/Trail/MapServer/0`, // Trail segments (2,594)
        dash: [2, 1.4]
      },

      /* ---------------------------- infrastructure ---------------------------- */
      {
        id: 'barrie-water',
        group: 'Infrastructure',
        label: 'Water mains',
        kind: 'line',
        color: '#2563eb',
        url: `${BARRIE}/WaterInfrastructure/MapServer/7`, // Water Main (6,107)
        minZoom: 14,
        bbox: true
      },
      {
        id: 'barrie-sanitary',
        group: 'Infrastructure',
        label: 'Sanitary pipes',
        kind: 'line',
        color: '#dc2626',
        url: `${BARRIE}/SanitaryInfrastructure/MapServer/2`, // Sanitary Pipe (9,235)
        minZoom: 14,
        bbox: true
      },
      {
        id: 'barrie-storm',
        group: 'Infrastructure',
        label: 'Storm sewers',
        kind: 'line',
        color: '#0d9488',
        url: `${BARRIE}/StormInfrastructure/MapServer/1`, // Storm Linear (12,075)
        minZoom: 14,
        bbox: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'barrie-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${BARRIE}/AddressVW/MapServer/0`, // Address VW (60,914)
        labelField: 'FULLADDR',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      },
      {
        id: 'barrie-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${BARRIE}/FacilitiesStreets/MapServer/10`, // Road Segment (3,644)
        labelField: 'FULLNAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'barrie-road-polygons',
        group: 'Context',
        label: 'Road polygons',
        kind: 'fill',
        color: '#94a3b8',
        url: `${BARRIE}/ExternalData/MapServer/5`, // Road Polygon 2016 (5,321)
        fillOpacity: 0.16
      },
      {
        id: 'barrie-heritage',
        group: 'Context',
        label: 'Cultural heritage',
        kind: 'circle',
        color: '#be185d',
        url: `${BARRIE}/FacilitiesStreets/MapServer/0`, // Cultural Heritage (94)
        labelField: 'TITLE',
        labelMinZoom: 15,
        radius: 4.5
      }
    ]
  },

  milton: {
    // The Town's extent, so an empty Milton map frames it.
    bounds: [
      [-80.161, 43.4172],
      [-79.7249, 43.6289]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'milton-zoning-urban',
        group: 'Planning',
        label: 'Urban zoning',
        kind: 'fill',
        color: '#6d28d9',
        url: `${MILTON}/WebMaps/UrbanZoning_202512171429/MapServer/8`, // Urban Zoning (2,543)
        labelField: 'LABEL',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },
      {
        id: 'milton-zoning-rural',
        group: 'Planning',
        label: 'Rural zoning',
        kind: 'fill',
        color: '#7c3aed',
        url: `${MILTON}/WebMaps/RuralZoning/MapServer/9`, // Rural Zoning (533)
        labelField: 'LABEL',
        labelMinZoom: 13.5,
        fillOpacity: 0.24
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'milton-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${MILTON}/Datasets/Parks/MapServer/0`, // Parks (94)
        labelField: 'NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },
      {
        id: 'milton-trails',
        group: 'Parks & trails',
        label: 'Trails',
        kind: 'line',
        color: '#65a30d',
        url: `${MILTON}/Datasets/Trails/MapServer/0`, // Trails (2,107)
        dash: [2, 1.4]
      },
      {
        id: 'milton-park-amenities',
        group: 'Parks & trails',
        label: 'Park amenities',
        kind: 'circle',
        color: '#16a34a',
        url: `${MILTON}/Datasets/Park_Amenities/MapServer/0`,
        labelField: 'NAME',
        labelMinZoom: 16,
        radius: 3.5
      },

      /* ---------------------------- infrastructure ---------------------------- */
      {
        id: 'milton-facilities',
        group: 'Infrastructure',
        label: 'Town facilities',
        kind: 'circle',
        color: '#0e7490',
        url: `${MILTON}/Datasets/Town_Facilities/MapServer/0`, // Town Facilities (19)
        labelField: 'NAME',
        labelMinZoom: 15,
        radius: 4.5
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'milton-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${MILTON}/Datasets/Address_Pts/MapServer/0`, // Address Points (46,476)
        labelField: 'DISPLAY_NAME',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      },
      {
        id: 'milton-wards',
        group: 'Context',
        label: 'Ward boundaries',
        kind: 'fill',
        color: '#0f6b48',
        url: `${MILTON}/Datasets/Wards/MapServer/0`, // Wards (4)
        labelField: 'Name',
        labelMinZoom: 11,
        fillOpacity: 0.05
      },
      {
        id: 'milton-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${MILTON}/Datasets/Roads/MapServer/0`, // Roads (3,344)
        labelField: 'STREET_NAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'milton-heritage',
        group: 'Context',
        label: 'Designated heritage',
        kind: 'circle',
        color: '#be185d',
        url: `${MILTON}/Datasets/HeritageProperties/MapServer/0`, // Heritage Properties (978)
        labelMinZoom: 15,
        radius: 4
      },
      {
        id: 'milton-schools',
        group: 'Context',
        label: 'Schools',
        kind: 'circle',
        color: '#b45309',
        url: `${MILTON}/Datasets/Schools/MapServer/0`, // Schools (36)
        labelField: 'NAME',
        labelMinZoom: 15,
        radius: 4
      }
    ]
  },

  cambridge: {
    // The City's extent, so an empty Cambridge map frames it.
    bounds: [
      [-80.4131, 43.3323],
      [-80.2509, 43.4721]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'cambridge-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${CAMBRIDGE_HOST}/HybridZoningBylaw/FeatureServer/0`, // Hybrid Zoning Bylaw (4,534)
        labelField: 'MAP_LABEL',
        labelMinZoom: 14,
        fillOpacity: 0.26,
        defaultOn: true
      },
      {
        id: 'cambridge-op-landuse',
        group: 'Planning',
        label: 'Official Plan land use',
        kind: 'fill',
        color: '#a21caf',
        url: `${CAMBRIDGE_HOST}/Landuse_2012/FeatureServer/0`, // Land Use 2012 (427)
        labelField: 'OP_LAND_USE_CATEGORY',
        labelMinZoom: 13.5,
        fillOpacity: 0.2
      },
      {
        id: 'cambridge-secondary-plans',
        group: 'Planning',
        label: 'Secondary plans',
        kind: 'fill',
        color: '#7c3aed',
        url: `${CAMBRIDGE_HOST}/Secondary%20Plans/FeatureServer/0`, // Secondary Plans (4)
        labelField: 'NAME',
        labelMinZoom: 12.5,
        fillOpacity: 0.12
      },
      {
        id: 'cambridge-oz-amendments',
        group: 'Planning',
        label: 'OP & zoning amendments',
        kind: 'fill',
        color: '#db2777',
        url: `${CAMBRIDGE_HOST}/OZ/FeatureServer/0`, // OP & Zoning Bylaw Amendments (214)
        labelField: 'REFERENCEFILE',
        labelMinZoom: 15,
        fillOpacity: 0.24
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'cambridge-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${CAMBRIDGE}/OpenData1/MapServer/6`, // Parks (243)
        labelField: 'PARK_NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },
      {
        id: 'cambridge-trails',
        group: 'Parks & trails',
        label: 'Trails',
        kind: 'line',
        color: '#65a30d',
        url: `${CAMBRIDGE}/OpenData1/MapServer/11`, // Trails (1,961)
        labelField: 'TRAIL_NAME',
        labelMinZoom: 15,
        dash: [2, 1.4]
      },
      {
        id: 'cambridge-bikeway',
        group: 'Parks & trails',
        label: 'Bikeway network',
        kind: 'line',
        color: '#0891b2',
        url: `${CAMBRIDGE}/OpenData3/MapServer/2`, // Bikeway Network (1,541)
        labelField: 'NAME',
        labelMinZoom: 15,
        dash: [1.4, 1.4]
      },

      /* ---------------------------- infrastructure ---------------------------- */
      {
        id: 'cambridge-water',
        group: 'Infrastructure',
        label: 'Water mains',
        kind: 'line',
        color: '#2563eb',
        url: `${CAMBRIDGE_HOST}/WaterPipe/FeatureServer/0`, // Water Pipe (14,352)
        minZoom: 14,
        bbox: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'cambridge-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${CAMBRIDGE_HOST}/AddressPoints/FeatureServer/0`, // Address Points (54,083)
        labelField: 'ADDRESS_LABEL',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      },
      {
        id: 'cambridge-heritage',
        group: 'Context',
        label: 'Heritage parcels',
        kind: 'fill',
        color: '#be185d',
        url: `${CAMBRIDGE_HOST}/HeritageParcels/FeatureServer/0`, // Heritage Parcels (1,161)
        labelField: 'STREET_NAME',
        labelMinZoom: 16,
        fillOpacity: 0.22
      },
      {
        id: 'cambridge-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${CAMBRIDGE_HOST}/Roads/FeatureServer/0`, // Roads (3,981)
        labelField: 'STREET_NAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'cambridge-wards',
        group: 'Context',
        label: 'Ward boundaries',
        kind: 'fill',
        color: '#0f6b48',
        url: `${CAMBRIDGE}/OpenData2/MapServer/20`, // Wards (8)
        labelField: 'MAP_LABEL',
        labelMinZoom: 11,
        fillOpacity: 0.05
      },
      {
        id: 'cambridge-planning-neighbourhoods',
        group: 'Context',
        label: 'Planning neighbourhoods',
        kind: 'fill',
        color: '#b45309',
        url: `${CAMBRIDGE}/OpenData1/MapServer/18`, // Planning Neighbourhoods (38)
        labelField: 'NHOOD_NAME',
        labelMinZoom: 12.4,
        fillOpacity: 0.04
      }
    ]
  },

  oshawa: {
    // The City's extent, so an empty Oshawa map frames it.
    bounds: [
      [-78.9585, 43.8501],
      [-78.7963, 44.0473]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'oshawa-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        // A GeoJSON file the City supplied, served beside the Ajax overlays.
        url: '/geo/oshawa-zoning.geojson', // Zoning (2,461 polygons)
        static: true,
        promoteId: 'OBJECTID_1',
        labelField: 'DESCRIPTION',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      }
    ]
  },

  whitby: {
    // The Town's extent, so an empty Whitby map frames it.
    bounds: [
      [-79.053014, 43.831795],
      [-78.875563, 44.030419]
    ],
    layers: [
      /* ---------------------------- parks & trails ---------------------------- */
      // Whitby publishes zoning only on an internal host, so — unlike the other
      // towns — this pack carries no Planning layer.
      {
        id: 'whitby-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${WHITBY}/WhitbyParks/FeatureServer/0`, // Parks and Open Spaces (529)
        labelField: 'PARK_NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'whitby-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${WHITBY}/WhitbySLRN/FeatureServer/0`, // Street centreline (3,995)
        labelField: 'ROAD_NAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'whitby-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${WHITBY}/WhitbyAddresses/FeatureServer/0`, // Addresses (49,237)
        labelField: 'ADDRESS',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  pickering: {
    // The City's extent, so an empty Pickering map frames it.
    bounds: [
      [-79.265755, 43.794461],
      [-79.006417, 44.01771]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'pickering-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        // The City's Interactive Zoning Map reads this layer from its consultant's org.
        url: `${PICKERING_ZONING}/1`, // Draft Zoning By-Law (3,345)
        labelField: 'ZONING_CODE_BASE',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'pickering-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${PICKERING}/10`, // Parks (198)
        labelField: 'PARKNAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'pickering-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${PICKERING_ROADS}/5`, // Road centreline (2,795)
        labelField: 'FULL_NAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'pickering-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${PICKERING}/0`, // Municipal address (42,778)
        labelField: 'LABEL2',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  clarington: {
    // The Municipality's extent, so an empty Clarington map frames it.
    bounds: [
      [-78.871906, 43.866878],
      [-78.437086, 44.098641]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'clarington-zoning',
        group: 'Planning',
        label: 'Zoning By-Law 84-63',
        kind: 'fill',
        color: '#6d28d9',
        url: `${CLARINGTON}/Clarington_Zoning_ByLaw_84_63_publicview/FeatureServer/0`, // (2,714)
        labelField: 'Zoning',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },
      {
        id: 'clarington-zoning-2005',
        group: 'Planning',
        label: 'Zoning By-Law 2005-109',
        kind: 'fill',
        color: '#7c3aed',
        // Clarington's zoning is split across two by-laws; both are needed to cover the whole town.
        url: `${CLARINGTON}/Clarington_Zoning_ByLaws_2005_103_publicview/FeatureServer/0`, // (616)
        labelField: 'Zoning',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'clarington-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${CLARINGTON}/Parks_Point_Symbol_public_view/FeatureServer/0`, // Park parcels (108)
        labelField: 'NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'clarington-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${CLARINGTON}/Road_Section_Public_View/FeatureServer/0`, // Road sections (2,089)
        labelField: 'Street_Name',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'clarington-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${CLARINGTON}/AddressPoints_public_view/FeatureServer/0`, // Address points (37,709)
        labelField: 'ADDRESS_COMPOSITE',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  burlington: {
    // The City's extent, so an empty Burlington map frames it.
    bounds: [
      [-79.9617, 43.2845],
      [-79.7203, 43.4771]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'burlington-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${BURLINGTON}/Zoning_Bylaw_OpenData/MapServer/0`, // Zone codes (1,761)
        labelField: 'ZONING',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'burlington-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${BURLINGTON}/Parks/MapServer/0`, // Parks (176)
        labelField: 'PARKNAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'burlington-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${BURLINGTON}/Road_Segments/MapServer/0`, // Road segments (4,486)
        labelField: 'STREET_NAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'burlington-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${BURLINGTON}/AddressPoints/MapServer/0`, // Address points (60,361)
        labelField: 'ADDRESS',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  oakville: {
    // The Town's extent, so an empty Oakville map frames it.
    bounds: [
      [-79.8118, 43.3706],
      [-79.6241, 43.5252]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'oakville-zoning-south',
        group: 'Planning',
        label: 'Zoning (south of Dundas)',
        kind: 'fill',
        color: '#6d28d9',
        // Oakville's zoning is two by-laws: 2014-014 south of Dundas, 2009-189 north of it.
        url: `${OAKVILLE}/PD_Zoning/MapServer/11`, // By-law 2014-014 (4,271)
        labelField: 'ZONE',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },
      {
        id: 'oakville-zoning-north',
        group: 'Planning',
        label: 'Zoning (north of Dundas)',
        kind: 'fill',
        color: '#7c3aed',
        url: `${OAKVILLE}/PD_Zoning/FeatureServer/22`, // By-law 2009-189 (801)
        labelField: 'ZONE',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'oakville-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${OAKVILLE}/Parks_and_Recreation/MapServer/5`, // Parks (567)
        labelField: 'PARK_NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'oakville-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${OAKVILLE}/Road_Segments/MapServer/21`, // Road segments (7,195)
        labelField: 'FULL_STREET_NAME',
        labelMinZoom: 15,
        minZoom: 13
      }
    ]
  },

  'halton-hills': {
    // The Town's extent, so an empty Halton Hills map frames it.
    bounds: [
      [-80.0872, 43.5231],
      [-79.785, 43.7354]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      // Halton Hills' parks and address layers sit behind a token, so only its
      // zoning is public.
      {
        id: 'halton-hills-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${HALTON_HILLS}/Planning/Zoning/MapServer/1`, // Zoning By-law 2010-0050 (1,466)
        labelField: 'ZONING',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      }
    ]
  },

  kitchener: {
    // The City's extent, so an empty Kitchener map frames it.
    bounds: [
      [-80.574064, 43.353265],
      [-80.377345, 43.507259]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'kitchener-zoning',
        group: 'Planning',
        label: 'Land zoning',
        kind: 'fill',
        color: '#6d28d9',
        url: `${KITCHENER}/Basemaps/Land_Zoning/MapServer/112`, // Land zoning (3,234)
        labelField: 'ZONE_TYPE',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'kitchener-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${KITCHENER_HOST}/Parks/FeatureServer/0`, // Park boundaries (541)
        labelField: 'PARK',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'kitchener-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${KITCHENER_HOST}/Roads/FeatureServer/0`, // Roads (6,146)
        labelField: 'STREET',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'kitchener-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${KITCHENER_HOST}/Addresses/FeatureServer/0`, // Addresses (132,329)
        labelField: 'ADDRESS',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  waterloo: {
    // The City's extent, so an empty Waterloo map frames it.
    bounds: [
      [-80.625976, 43.432268],
      [-80.467381, 43.531213]
    ],
    layers: [
      /* ---------------------------- parks & trails ---------------------------- */
      // Waterloo's zoning service is token-gated, so this pack carries no
      // Planning layer.
      {
        id: 'waterloo-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${WATERLOO}/Parks/FeatureServer/0`, // Parks (310)
        labelField: 'PARK_NAME',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'waterloo-roads',
        group: 'Context',
        label: 'Road segments',
        kind: 'line',
        color: '#475569',
        url: `${WATERLOO}/Roads/FeatureServer/0`, // Roads (3,475)
        labelField: 'STREET_NAME',
        labelMinZoom: 15,
        minZoom: 13
      },
      {
        id: 'waterloo-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${WATERLOO}/Addresses/FeatureServer/0`, // Addresses (55,873)
        labelField: 'CIVIC_ADDR',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  innisfil: {
    // The Town's extent, so an empty Innisfil map frames it.
    bounds: [
      [-79.73054, 44.162614],
      [-79.511476, 44.406586]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'innisfil-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${SIMCOE}/Innisfil/INN_PUBLIC_Zoning/MapServer/0`, // Zoning (10,570)
        labelField: 'LABEL',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'innisfil-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${SIMCOE}/Innisfil/INN_PUBLIC_Facilities/MapServer/1`, // Parks (87)
        labelField: 'Name',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'innisfil-roads',
        group: 'Context',
        label: 'Road jurisdiction',
        kind: 'line',
        color: '#475569',
        url: `${SIMCOE}/Innisfil/INN_PUBLIC_RoadJurisdiction/MapServer/0`, // Road jurisdiction (1,871)
        labelField: 'LABEL',
        labelMinZoom: 15,
        minZoom: 13
      }
    ]
  },

  'new-tecumseth': {
    // The Town's extent, so an empty New Tecumseth map frames it.
    bounds: [
      [-79.89434, 43.995226],
      [-79.666309, 44.187269]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'new-tecumseth-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${SIMCOE}/NewTecumseth/NewTecumseth_OperationalLayers_Dynamic_Public/MapServer/31`, // Zoning 2021 (1,757)
        labelField: 'Zoning',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'new-tecumseth-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${SIMCOE}/NewTecumseth/NewTecumseth_OperationalLayers_Dynamic_Public/MapServer/24`, // Parks (44)
        labelField: 'Address',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'new-tecumseth-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${SIMCOE}/NewTecumseth/NewTecumseth_OperationalLayers_Dynamic_Public/MapServer/1`, // Address points (14,836)
        labelField: 'Address',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  orillia: {
    // The City's extent, so an empty Orillia map frames it.
    bounds: [
      [-79.4764, 44.566515],
      [-79.368802, 44.645237]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'orillia-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${SIMCOE}/Orillia/Zone_Mapping/MapServer/0`, // Zone mapping (1,356)
        labelField: 'ZONE',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'orillia-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${SIMCOE}/Orillia/Addresses/MapServer/0`, // Address points (11,274)
        labelField: 'FULL_ADDRESS',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  },

  'wasaga-beach': {
    // The Town's extent, so an empty Wasaga Beach map frames it.
    bounds: [
      [-80.142575, 44.452068],
      [-79.964909, 44.569545]
    ],
    layers: [
      /* ------------------------------- planning ------------------------------ */
      {
        id: 'wasaga-zoning',
        group: 'Planning',
        label: 'Zoning By-Law',
        kind: 'fill',
        color: '#6d28d9',
        url: `${SIMCOE}/WasagaBeach/WB_ZoningWebsite/MapServer/1`, // Parcel zoning (16,640)
        labelField: 'LABEL',
        labelMinZoom: 13.5,
        fillOpacity: 0.26,
        defaultOn: true
      },

      /* ---------------------------- parks & trails ---------------------------- */
      {
        id: 'wasaga-parks',
        group: 'Parks & trails',
        label: 'Parks',
        kind: 'fill',
        color: '#15803d',
        url: `${SIMCOE}/WasagaBeach/WB_Parks_Recreation_Areas_Website/MapServer/1`, // Parks & recreation areas (41)
        labelField: 'Name',
        labelMinZoom: 14,
        fillOpacity: 0.3,
        defaultOn: true
      },

      /* -------------------------------- context -------------------------------- */
      {
        id: 'wasaga-address',
        group: 'Context',
        label: 'Address points',
        kind: 'circle',
        color: '#64748b',
        url: `${SIMCOE}/WasagaBeach/WB_ZoningWebsite/MapServer/0`, // Civic address points (17,084)
        labelField: 'STNAME',
        labelMinZoom: 17,
        minZoom: 16,
        radius: 2.2,
        bbox: true
      }
    ]
  }
}
