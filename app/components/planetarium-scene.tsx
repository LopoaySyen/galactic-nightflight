"use client";
import { useObservationLanguage, ObservationLanguageProvider } from './observation-language';


import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { stationCamera, tourStops } from "@/lib/rendering/sky-tour";
import { DustSightline } from "./dust-sightline";
import { FlightControls, FlyTo, modelLabel, useSpaceFlight } from './flight-controls';
import { distanceLabel, flightDestinations, panSpaceCamera, relativePositionLabel, relativeTo, type FlightPoint, type LocalOffset } from '@/lib/rendering/space-flight';
import { createNeighbourhood, resolvedStar, stellarHit } from '@/lib/rendering/stellar-neighbourhood';
import { stellarSurfaces } from '@/lib/rendering/stellar-surfaces';
import { volumeWeight } from '@/lib/rendering/deep-sky-volume';
import { discCamera } from '@/lib/rendering/disc-frame';
import { vectorLength, subtractVector } from '@/lib/physics/vector';
import { SkyTour } from "./sky-tour";
import { SkySnapshot } from "./sky-snapshot";
import { FullscreenButton } from "./fullscreen-button";
import { captureSky } from "@/lib/rendering/sky-snapshot";
import { FlightIcon } from "./flight-icon";
import { GalaxyMinimap, PositionDials } from "./galaxy-minimap";
import { observationLink, readObservationLink, type SkyView } from '@/lib/rendering/observation-link';
import { frameAtlasTarget } from '@/lib/rendering/atlas-focus';
import { CopyViewButton, AzimuthScale, InstrumentRange, SkyClock } from "./observation-instruments";
import { galactocentricRadiusParsec, normalizeDegrees } from "@/lib/physics/coordinates";
import { fluxRatioFromMagnitudeDifference } from "@/lib/physics/photometry";
import {
  circularVelocityAtPosition,
  integratePhaseSpaceLeapfrog,
  type PhaseSpaceState,
} from "@/lib/physics/kinematics";
import type { Vector3 } from "@/lib/physics/vector";
import { numericalBenchmarkEmitters } from "@/lib/rendering/benchmark-catalog";
import { projectNumericalBenchmark } from "@/lib/rendering/benchmark-renderer";
import type { ObservationMode, RenderScope, ViewCamera } from "@/lib/rendering/contracts";
import {
  projectGalacticAllSkyPixelsToView,
  type GalaxyColourGrade,
} from "@/lib/rendering/galaxy-radiance";
import {
  projectPreparedGalaxyPointSources,
} from "@/lib/rendering/galaxy-star-renderer";
import {
  cataloguedExtragalacticSources,
  projectPreparedExtragalacticSources,
  statisticalBackgroundGalaxies,
} from "@/lib/rendering/extragalactic-catalog";
import {
  deepSkyImageSources,
  projectDeepSkyImageSources,
} from "@/lib/rendering/deep-sky-image-catalog";
import { modelStarCount, observedRenderingAnchors } from "@/lib/rendering/star-population";
import { parseObservedBrightStarCatalog } from "@/lib/rendering/observed-star-catalog";
import type { PointSourceSample } from "@/lib/rendering/contracts";
import { openGaiaBrightStarCatalog } from "@/lib/rendering/gaia-bright-star-catalog";
import { includeNearbyStars, nearbyStars, replacedGaiaRows } from "@/lib/rendering/nearby-star-catalog";
import {
  altitudeFromSkyDirection,
  applyAtmosphereToViewPixels,
  atmosphericExtinctionMagnitude,
  daylightVisibilityPenaltyMagnitude,
  type AtmospherePreset,
} from "@/lib/rendering/planet-atmosphere";
import { createCameraBasis, projectDirectionPerspective, fieldLabel, minFieldDegrees, maxFieldDegrees } from "@/lib/rendering/projection";
import { productionRenderBlockers } from "@/lib/rendering/production-gate";
import {
  projectPlanetTerrainPixels,
  type GroundTextureRaster,
} from "@/lib/rendering/terrain-projection";

import { horizonCoordinates, localZenith, localToGalactic, planetaryFrame } from "@/lib/rendering/local-frame";
import { createTerrainGpuRenderer, type TerrainGpuRenderer } from "@/lib/rendering/terrain-gpu";
import { createStarGpuRenderer, type StarGpuRenderer } from "@/lib/rendering/star-gpu";
import { stellarScintillation, starScintillationPhase } from "@/lib/rendering/stellar-scintillation";
import { createSkyBackgroundGpuRenderer, type SkyBackgroundGpuRenderer } from "@/lib/rendering/sky-background-gpu";
import { resolveQuickView, turnInLocalFrame } from "@/lib/rendering/quick-view";
import { useSkyComputation } from "./use-sky-computation";
import type { SkyComputeRequest } from "@/lib/rendering/sky-compute.worker";
import { loadDustSurveys } from "@/lib/rendering/dust-surveys";
import { loadGalacticFieldCache, type GalacticFieldCache } from "@/lib/rendering/galaxy-field-cache";
import { blendDeepSkyPhoto } from "@/lib/rendering/deep-sky-composite";
import { packLensStars } from "@/lib/rendering/lens-stars";
import { atSolarOrigin, SOLAR_ORIGIN, STAR_STRIDE, packStarVertices, unpackStellarField } from "@/lib/rendering/stellar-buffer";
import { StarDetail } from "./star-detail";
import {SunDetail} from './sun-detail';
import {directionToSun,solarViewingPosition,solarSurveyWeight} from '@/lib/rendering/solar-star';
import {earthObservation,earthSolarNoon,EARTH_MIN_DATE,EARTH_MAX_DATE,type EarthSettings} from '@/lib/rendering/earth-observer';
import { DeepSkyDetail } from "./deep-sky-detail";
import { CompactObjectDetail } from './compact-object-detail';
import { compactObjects, compactObjectsById, compactObjectAtTime, compactViewObserver, type CompactObject } from '@/lib/rendering/compact-object-catalog';
import { compactCamera, sideTilt, lensLink, readLensLink, type LensLink, type LensStyle } from '@/lib/rendering/compact-camera';
import { lensView } from '@/lib/physics/gravitational-lensing';
import {kerrCameraExposure} from '@/lib/physics/kerr';
import {createSoftwareLens,type SoftwareStatus} from '@/lib/rendering/compact-object-software';
import {createCompactGpuRenderer,nearestResolvedCompact,type CompactRenderer} from '@/lib/rendering/compact-object-gpu';
import { SkyCollection } from "./sky-collection";
import { SkySearch } from "./sky-search";
import { buildSkySearchIndex, type SkySearchEntry } from "@/lib/rendering/sky-search";
import { deepSkyTargetsById, pickDeepSkyTarget, isSkyPointObscured, type DeepSkyTarget, type DeepSkyHitArea } from "@/lib/rendering/sky-object-catalog";
import { createSkyPointerController, zoomField, type CompletedSkyGesture } from "@/lib/rendering/sky-pointer";
import { drawObservedStarLabels, pickObservedStar, starName } from "@/lib/rendering/observed-star-interaction";
import { pointSourcePositionAtTime } from "@/lib/physics/kinematics";

import {observerPresets,cameraFacingGalacticCentre,galacticDiscOverview} from "@/lib/rendering/observer-presets";
import {observationTutorialSteps,shouldShowObservationTutorial,rememberObservationTutorial} from "@/lib/rendering/observation-tutorial";
import {ObservationTutorial} from "./observation-tutorial";
import {ObservationMusic} from "./observation-music";

const SOLAR_X_PARSEC = -8_277;
const INITIAL_OBSERVER_POSITION = { x: SOLAR_X_PARSEC, y: 0, z: 0 } as const;
const MAXIMUM_SIMULATION_TIME_YEARS = 1_000_000;

type PanelName = "direction" | "view" | "location" | "physics" | "cosmos" | null;

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

// This example is created on entry, so the date follows the user's visit.
function todayAtEquatorialNoon() {
  return earthSolarNoon({ utcMillis: Date.now(), latitudeDegrees: 0, longitudeDegrees: 0 });
}

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function directionFromLongitudeLatitude(
  longitudeDegrees: number,
  latitudeDegrees: number,
): Vector3 {
  const longitude = degreesToRadians(longitudeDegrees);
  const latitude = degreesToRadians(latitudeDegrees);
  const cosineLatitude = Math.cos(latitude);
  return {
    x: cosineLatitude * Math.cos(longitude),
    y: cosineLatitude * Math.sin(longitude),
    z: Math.sin(latitude),
  };
}

function formatParsec(value: number, locale = "zh-CN"): string {
  if (Math.abs(value)<1e-10) return "0";
  if (Math.abs(value) < .05) return value.toExponential(1);
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: Math.abs(value) < 1_000 ? 1 : 0,
  }).format(value);
}

function linearChannelToDisplay(channel: number): number {
  return Math.round(255 * clamp(channel ** (1 / 2.2), 0, 1));
}

function restFieldAngle() { return window.innerHeight > window.innerWidth ? 54 : 82; }

function formatTimeYears(value: number, locale = "zh-CN"): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${new Intl.NumberFormat(locale, { maximumFractionDigits: Math.abs(value) < 100 ? 1 : 0 }).format(Math.abs(value))} 年`;
}

function observationModeLabel(mode: ObservationMode): string {
  if (mode === "camera") return "可见光相机";
  if (mode === "near-infrared") return "近红外相机";
  if (mode === "dark-adapted") return "暗适应裸眼";
  return "普通裸眼";
}

function observationModeDescription(mode: ObservationMode): string {
  if (mode === "camera") return "相机能呈现更多暗星和色彩。曝光由你控制。";
  if (mode === "near-infrared") return "近红外下尘埃遮挡较弱。这里用假彩色显示模拟信号，恒星亮度按光学数据估算。";
  if (mode === "dark-adapted") return "适应黑暗后，肉眼能看到更多暗星，但更难辨别颜色。";
  return "模拟双眼刚进入暗处时能看到的亮星和色彩。";
}

export function PlanetariumScene({ initialLanguage = 'zh' }: { initialLanguage?: 'zh' | 'en' }) {
  return <ObservationLanguageProvider initialLanguage={initialLanguage}><PlanetariumView/></ObservationLanguageProvider>;
}

type Departure = {
  kind: 'disc' | 'black-hole' | 'star';
  view: SkyView;
  earth: EarthSettings | null;
  current: PhaseSpaceState;
  epoch: PhaseSpaceState;
};

function PlanetariumView() {
  const { language, locale, t, toggleLanguage } = useObservationLanguage();
  const [scope, setScope] = useState<RenderScope>("galaxy-prediction");
  const [observationMode, setObservationMode] = useState<ObservationMode>("camera");
  const [observedBrightStars, setObservedBrightStars] = useState<ReturnType<typeof parseObservedBrightStarCatalog>>([]);
  const [gaiaMagnitudes, setGaiaMagnitudes] = useState<Float32Array>();
  const [fullGaia,setFullGaia] = useState<ReturnType<typeof openGaiaBrightStarCatalog> & {excluded:number[]}>();
  const [gaiaLayerFailed,setGaiaLayerFailed] = useState(false);
  const [gaiaTarget, setGaiaTarget] = useState<PointSourceSample>();
  const [catalogueState, setCatalogueState] = useState<"loading" | "ready" | "failed">("loading");
  const [gaiaCatalogueState, setGaiaCatalogueState] = useState<"loading" | "ready" | "failed">("loading");
  const [viewAngles, setCamera] = useState<ViewCamera>({
    azimuthDegrees: -13,
    elevationDegrees: 1,
    horizontalFieldOfViewDegrees: 82,
  });
  const [galacticObserverPositionParsec, setObserverPositionParsec] = useState<Vector3>(INITIAL_OBSERVER_POSITION);
  const [localOffset,setLocalOffset]=useState<LocalOffset>();
  const [observerVelocityKilometresPerSecond, setObserverVelocityKilometresPerSecond] = useState<Vector3>(() => circularVelocityAtPosition(INITIAL_OBSERVER_POSITION));
  const [simulationTimeYears, setSimulationTimeYears] = useState(0);
  const [earthView, setEarthView] = useState<ReturnType<typeof earthObservation> | null>(null);
  const earthSettings = earthView?.settings ?? null;
  const earthActive = earthView !== null;
  const [followEarth, setFollowEarth] = useState(true);
  const observerPositionParsec=earthView?.observerPosition??galacticObserverPositionParsec;
  const [earthSpeed,setEarthSpeed]=useState(3600);
  const [timeSpeedPower, setTimeSpeedPower] = useState(3);
  const [timeDirection, setTimeDirection] = useState<1 | -1>(1);
  const [isTimePlaying, setIsTimePlaying] = useState(false);
  const [observerFollowsDynamics, setObserverFollowsDynamics] = useState(true);
  const [atmospherePreset, setAtmospherePreset] = useState<AtmospherePreset>("earth-clear");
  const [scintillationEnabled, setScintillationEnabled] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const scintillationTimeRef = useRef(0);
  const scintillationActive = scintillationEnabled && !reducedMotion && atmospherePreset !== "space" && scope === "galaxy-prediction";
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(preference.matches);
    sync(); preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  const [planetInclinationDegrees, setPlanetInclinationDegrees] = useState(22);
  const [displayExposureStops, setDisplayExposureStops] = useState(0);
  const [navigationNotice, setNavigationNotice] = useState("");
  const [centreLocked,setCentreLocked]=useState(false);
  const [tripOrigin,setTripOrigin]=useState<Departure|null>(null);
  const [blackHoleAccretionLog,setBlackHoleAccretionLog]=useState(-2);
  const [lensStyle,setLensStyle]=useState<LensStyle>('art');
  const blackHoleArtistic=lensStyle==='art';
  const blackHoleBolometric=lensStyle!=='visible';
  const showDisc=lensStyle!=='lens';
  const [blackHoleSkyExposure,setBlackHoleSkyExposure]=useState(.4);
  const [blackHoleSpins,setBlackHoleSpins]=useState<Record<string,number>>({});
  const [motionOverride,setMotionOverride]=useState<boolean>();
  const discFlowing=motionOverride ?? !reducedMotion;
  const [adjustingLens,setAdjustingLens]=useState(false);
  const [discFlowSpeed,setDiscFlowSpeed]=useState(1);
  // A close-up is an explicit trip. A map location within a parsec of the
  // Galactic Centre is still an ordinary observing site.
  const [encounter,setEncounter]=useState<{id:string;tilt:number;offset:Vector3;origin:Departure}|null>(null);
  const markedFrom=useRef<Departure|null>(null);
  const discOrigin=encounter?.origin ?? tripOrigin;
  // The Galaxy map and its shortcuts operate on the departure site. A lens
  // may be in another galaxy, outside the map and the orbit model entirely.
  const navigationPosition=encounter?.origin.view.position ?? observerPositionParsec;
  const liveCompactObjects=useMemo(()=>compactObjects.map(base=>({...compactObjectAtTime(base,simulationTimeYears),spin:blackHoleSpins[base.id]??base.spin})),[simulationTimeYears,blackHoleSpins]);
  const closeLens = encounter && liveCompactObjects.find(object=>object.id===encounter.id);
  const preciseEye=encounter??localOffset;
  const nearbyHole=closeLens || liveCompactObjects.find(o=>
    vectorLength(subtractVector(o.positionParsec,observerPositionParsec))<(o.id==='m87-star'?2:.02));
  const [tutorialStep,setTutorialStep]=useState<number|null>(null);
  const [welcome, setWelcome] = useState(false);
  const [viewSection, setViewSection] = useState<'light'|'air'|'layers'>('light');
  const [viewReady,setViewReady]=useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [tourPaused, setTourPaused] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const manuallyFramed = useRef(false);
  const [photoStatus, setPhotoStatus] = useState<Record<string, 'loading' | 'ready' | 'failed'>>({});
  const restoreDeparture = useRef<(() => void) | null>(null);
  const touring = tourIndex !== null;
  const [minimalInterface, setMinimalInterface] = useState(false);
  const atmosphereZenith = useMemo(() => earthView?.frame.zenith??localZenith(planetInclinationDegrees), [earthView,planetInclinationDegrees]);
  const camera = useMemo<ViewCamera>(() => ({ ...(centreLocked?cameraFacingGalacticCentre(observerPositionParsec,viewAngles):viewAngles),
    upDirection: atmospherePreset === "space" ? (centreLocked?undefined:viewAngles.upDirection) : atmosphereZenith,
  }), [viewAngles, centreLocked, observerPositionParsec, atmospherePreset, atmosphereZenith]);
  useEffect(()=>{
    if(!centreLocked||atmospherePreset==="space")return;
    const distance=Math.hypot(observerPositionParsec.x,observerPositionParsec.y,observerPositionParsec.z);
    if(distance<1e-9)return;
    const altitude=Math.asin(clamp((-observerPositionParsec.x*atmosphereZenith.x-observerPositionParsec.y*atmosphereZenith.y-observerPositionParsec.z*atmosphereZenith.z)/distance,-1,1))*180/Math.PI;
    if(altitude<8){const frame=requestAnimationFrame(()=>{setAtmospherePreset("space");setNavigationNotice("中心锁定的方向被地平线遮挡或紧贴地面，已切换为无大气视图，继续跟随银河中心。");});return()=>cancelAnimationFrame(frame);}
  },[centreLocked,observerPositionParsec,atmosphereZenith,atmospherePreset]);
  const [localSunAltitudeDegrees, setSunAltitudeDegrees] = useState(-18);
  const sunAltitudeDegrees=earthView?.altitudeDegrees??localSunAltitudeDegrees;
  const [sunAzimuthDegrees, setSunAzimuthDegrees] = useState(240);
  const [includeModel, setIncludeModel] = useState(true);
  const [showExtragalactic, setShowExtragalactic] = useState(true);
  const [showDeepSkyImages, setShowDeepSkyImages] = useState(true);
  const [enhanceDeepSkyScale, setEnhanceDeepSkyScale] = useState(false);
  const [galaxyColourGrade, setGalaxyColourGrade] = useState<GalaxyColourGrade>("immersive");
  const [activePanel, setActivePanel] = useState<PanelName>(null);
  const [showCoordinateGrid, setShowCoordinateGrid] = useState(false);
  const [showGalacticPlane, setShowGalacticPlane] = useState(false);
  const [showBenchmarkLabels, setShowBenchmarkLabels] = useState(false);
  const [isSkyDragging, setIsSkyDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const skyBackgroundRef = useRef<HTMLCanvasElement>(null);
  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const starCanvasRef = useRef<HTMLCanvasElement>(null);
  const nearCanvasRef=useRef<HTMLCanvasElement>(null);
  const neighbourhoodRef=useRef<ReturnType<typeof createNeighbourhood>|undefined>(undefined);
  const activeVolumeRef=useRef<string | undefined>(undefined);
  const drawnModelRef=useRef<string | undefined>(undefined);
  const [drawnModelId,setDrawnModelId]=useState<string>();
  const terrainCanvasRef = useRef<HTMLCanvasElement>(null);
  const compactCanvasRef = useRef<HTMLCanvasElement>(null);
  const compactRendererRef = useRef<CompactRenderer|null>(null);
  const compactSoftwareRef = useRef<HTMLCanvasElement>(null);
  const [softwareStatus,setSoftwareStatus]=useState<SoftwareStatus|null>(null);
  const [lensGrid,setLensGrid]=useState(false);
  const lensSourcesRef=useRef<Uint16Array<ArrayBuffer>|undefined>(undefined);
  const lensStarsKeyRef=useRef('');
  const flightDiscTimeRef=useRef(0);
  const meteringRef=useRef<{key:string;stops:number} | null>(null);
  const lensSkyRef=useRef<Uint8ClampedArray|null>(null);
  const lensInitialisedRef=useRef(false);
  const starsGpuRef = useRef<StarGpuRenderer | null>(null);
  const backgroundGpuRef = useRef<SkyBackgroundGpuRenderer | null>(null);
  const uploadedSourcesRef = useRef<typeof preparedGalaxyPointSources>(undefined);
  const uploadedBackgroundRef = useRef<Uint8ClampedArray | null>(null);
  const backgroundProjectionKeyRef = useRef("");
  const latestDrawRef = useRef<() => void>(() => {});
  const [renderError, setRenderError] = useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const [selectedCompactId,setSelectedCompactId]=useState<string|null>(null);
  const selectedCompact=liveCompactObjects.find(object=>object.id===selectedCompactId);
  const [selectedDeepSkyId,setSelectedDeepSkyId]=useState<string|null>(null);
  const selectedDeepSky=selectedDeepSkyId?deepSkyTargetsById.get(selectedDeepSkyId):undefined;
  const searchButtonRef=useRef<HTMLButtonElement>(null);
  const deepSkyHitAreasRef=useRef<DeepSkyHitArea[]>([]);
  const [selectedStarId, setSelectedStarId] = useState<string | null>(null);
  const radianceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const deepSkyImagesRef = useRef<Map<string, { observational: HTMLCanvasElement; immersive: HTMLCanvasElement; mask: {width:number;height:number;pixels:Uint8ClampedArray} }>>(new Map());
  const terrainGpuRef = useRef<TerrainGpuRenderer | null>(null);
  const planetPanoramaRasterRef = useRef<GroundTextureRaster | null>(null);
  const planetGroundImageRef = useRef<HTMLImageElement | null>(null);
  const planetTerrainImageRef = useRef<HTMLImageElement | null>(null);
  const planetGroundTextureRef = useRef<GroundTextureRaster | null>(null);
  const groundProjectionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const groundProjectionCacheKeyRef = useRef("");
  const drawRequestRef = useRef<number | null>(null);
  const [planetTerrainAssetVersion, setPlanetTerrainAssetVersion] = useState(0);
  const skyPointerRef = useRef(createSkyPointerController());
  const completedSkyGestureRef = useRef<CompletedSkyGesture | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const animationTimeRef = useRef<number | null>(null);
  const accumulatedElapsedYearsRef = useRef(0);
  const simulationTimeRef = useRef(0);
  const observerDynamicsRef = useRef<PhaseSpaceState>({
    positionParsec: INITIAL_OBSERVER_POSITION,
    velocityKilometresPerSecond: circularVelocityAtPosition(INITIAL_OBSERVER_POSITION),
  });
  const observerEpochRef = useRef<PhaseSpaceState>({
    positionParsec: INITIAL_OBSERVER_POSITION,
    velocityKilometresPerSecond: circularVelocityAtPosition(INITIAL_OBSERVER_POSITION),
  });
  const [isPositionScrubbing, setIsPositionScrubbing] = useState(false);
  const [surveys,setSurveys] = useState<Uint8Array | null>();
  const [allowPreview,setAllowPreview] = useState(false);
  const [galacticFieldCache,setGalacticFieldCache]=useState<GalacticFieldCache|null>(null);
  const observedStars = useMemo(() => includeNearbyStars(observedBrightStars), [observedBrightStars]);
  const observedStarsById = useMemo(() => {
    const sources = new Map(observedStars.map(source => [source.id, source]));
    if (gaiaTarget) sources.set(gaiaTarget.id,gaiaTarget);
    return sources;
  }, [observedStars,gaiaTarget]);
  const selectedStar = selectedStarId ? observedStarsById.get(selectedStarId) : undefined;
  const destinations=useMemo(()=>flightDestinations(liveCompactObjects,simulationTimeYears,observedStarsById),
    [liveCompactObjects,simulationTimeYears,observedStarsById]);
  // Earth orbits within ~5 microparsecs of the reference origin. Reuse
  // its dust field and star preparation, retaining the actual topocentric
  // position for parallax, the Sun, the local horizon and object picking.
  // Surface details in the star field are independent of the small orbital
  // tilt adjustment. Only the Kerr rays need the full sub-parsec offset.
  const pilotPoint:FlightPoint={position:observerPositionParsec,local:preciseEye};
  const flight=useSpaceFlight({
    point:pilotPoint,camera,targets:destinations,
    selected:selectedCompactId??closeLens?.id??selectedDeepSkyId??selectedStarId,
    disabled:!viewReady||touring||tutorialStep!==null||previewOpen||searchOpen||!!activePanel,
    onBegin:()=>beginFlight(),
    onMove:(point,nextCamera)=>{
      const positionParsec=point.position;
      const velocityKilometresPerSecond=circularVelocityAtPosition(positionParsec);
      observerDynamicsRef.current={positionParsec,velocityKilometresPerSecond};
      observerEpochRef.current=observerDynamicsRef.current;
      setObserverPositionParsec(positionParsec);setLocalOffset(point.local);
      setObserverVelocityKilometresPerSecond(velocityKilometresPerSecond);
      if(nextCamera)setCamera(nextCamera);
    },
  });
  const {interrupt:interruptFlight,end:endFlight}=flight;
  const travelling=flight.moving && !nearbyHole;
  const fastTravel=travelling && flight.pace>10;
  const fieldPosition = nearbyHole ? nearbyHole.positionParsec
    : earthActive && simulationTimeYears===0 ? SOLAR_ORIGIN : observerPositionParsec;
  const inSurvey = solarSurveyWeight(fieldPosition,simulationTimeYears)>0;
  const hasSurvey = !!fullGaia && (!includeModel || inSurvey);
  const anchorTarget = selectedStar?.observedData?.catalog === 'gaia-dr3'
    ? (hasSurvey ? undefined : selectedStar) : (includeModel ? selectedStar : undefined);
  const galaxyPointSources = useMemo(() => {
    const anchors = includeModel ? observedRenderingAnchors(observedStars, anchorTarget?.id) : observedStars.slice();
    if (anchorTarget?.observedData?.catalog === 'gaia-dr3') anchors.push(anchorTarget);
    return earthActive ? anchors.filter(source => source.id !== 'sun') : anchors;
  }, [observedStars, anchorTarget, earthActive, includeModel]);
  const needsField = !atSolarOrigin(fieldPosition) || observationMode === 'near-infrared';
  const captureCoarseSky=useCallback((request:SkyComputeRequest)=>backgroundGpuRef.current?.captureCoarseSky(request.position,request.mode,request.grade,request.width,request.lensBackground)??null,[]);
  const { result: skyComputation, points: latestPoints, state: computeState } = useSkyComputation(
    galaxyPointSources, fieldPosition, simulationTimeYears, observationMode,
    galaxyColourGrade, isPositionScrubbing || isTimePlaying || travelling,
    galacticFieldCache,captureCoarseSky,!needsField,includeModel,fullGaia,fastTravel?'flight':isPositionScrubbing,surveys,viewReady && (!needsField || surveys !== undefined || allowPreview || isPositionScrubbing || travelling), !!nearbyHole,
  );
  // A distant set of foreground samples must not become an apparent
  // cluster at the previous site during a jump.
  const mapSample = latestPoints && !earthActive && !encounter && !isTimePlaying &&
    (isPositionScrubbing || (latestPoints.partial && activePanel==='location'));
  const displayPosition = mapSample ? latestPoints.position : (galacticFieldCache||earthActive||nearbyHole||flight.active)
    ? observerPositionParsec : compactViewObserver(observerPositionParsec,skyComputation?.position,liveCompactObjects);
  const skyPoints = latestPoints && latestPoints.includeModel===includeModel &&
    Math.hypot(latestPoints.position.x-displayPosition.x,latestPoints.position.y-displayPosition.y,
      latestPoints.position.z-displayPosition.z)<(travelling||flight.active&&latestPoints.partial?180:isTimePlaying || isPositionScrubbing ? 50 : nearbyHole ? 3 : 1) ? latestPoints : null;
  const preparedGalaxyPointSources = useMemo(()=>earthActive?skyPoints?.sources.filter(source=>source.id!=='sun'):skyPoints?.sources,[skyPoints,earthActive]);
  const canvasField = useRef<{vertices:Float32Array; points:ReturnType<typeof unpackStellarField>} | null>(null);
  const preparedExtragalacticSources = skyPoints?.galaxies;
  const searchIndex=useMemo(()=>searchOpen ? buildSkySearchIndex(observedStars) : [],[observedStars, searchOpen]);
  const namedPreparedStars = useMemo(() => (preparedGalaxyPointSources ?? []).filter(source =>
    source.role === "observed-bright-star" && source.displayName), [preparedGalaxyPointSources]);
  const releaseSkyPointerCapture = useCallback((pointerId:number|null) => {
    if(pointerId===null)return;
    const canvas=canvasRef.current;
    try { if(canvas?.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId); }
    catch { /* The browser may already have released the pointer. */ }
  },[]);
  const finishSkyPointer = useCallback((event:Pick<PointerEvent,"pointerId"|"clientX"|"clientY">) => {
    const gesture=skyPointerRef.current.end(event);
    if(gesture)completedSkyGestureRef.current=gesture;
    if(skyPointerRef.current.activePointerId===null)setIsSkyDragging(false);
    releaseSkyPointerCapture(event.pointerId);
  },[releaseSkyPointerCapture]);
  const cancelSkyPointer = useCallback(() => {
    const pointerId=skyPointerRef.current.activePointerId;
    const secondId=skyPointerRef.current.secondPointerId;
    skyPointerRef.current.cancel();completedSkyGestureRef.current=null;
    setIsSkyDragging(false);releaseSkyPointerCapture(pointerId);releaseSkyPointerCapture(secondId);
  },[releaseSkyPointerCapture]);
  useEffect(() => {
    const onVisibility=()=>{if(document.hidden)cancelSkyPointer();};
    window.addEventListener("pointerup",finishSkyPointer,true);
    window.addEventListener("pointercancel",cancelSkyPointer,true);
    window.addEventListener("blur",cancelSkyPointer);
    document.addEventListener("visibilitychange",onVisibility);
    return()=>{window.removeEventListener("pointerup",finishSkyPointer,true);
      window.removeEventListener("pointercancel",cancelSkyPointer,true);window.removeEventListener("blur",cancelSkyPointer);
      document.removeEventListener("visibilitychange",onVisibility);};
  },[finishSkyPointer,cancelSkyPointer]);
  const zoom = useCallback((scale: number) => {
    interruptFlight();
    manuallyFramed.current = true;
    setTourPaused(true);
    setCamera(current => ({ ...current, horizontalFieldOfViewDegrees: zoomField(current.horizontalFieldOfViewDegrees, scale) }));
  }, [interruptFlight]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
      zoom(Math.exp(clamp(event.deltaY * units, -240, 240) * .0015));
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => canvas.removeEventListener('wheel', wheel);
  }, [zoom]);
  const sunDirection = useMemo(
    () => earthView?.sunDirection??localToGalactic(directionFromLongitudeLatitude(sunAzimuthDegrees, sunAltitudeDegrees), planetInclinationDegrees),
    [earthView,sunAltitudeDegrees, sunAzimuthDegrees, planetInclinationDegrees],
  );

  useEffect(() => {
    if (starCanvasRef.current) starsGpuRef.current = createStarGpuRenderer(starCanvasRef.current);
    if (skyBackgroundRef.current) backgroundGpuRef.current = createSkyBackgroundGpuRenderer(skyBackgroundRef.current);
    return () => { lensInitialisedRef.current=false;lensSourcesRef.current=undefined; compactRendererRef.current?.dispose();compactRendererRef.current=null; starsGpuRef.current?.dispose(); backgroundGpuRef.current?.dispose();
      neighbourhoodRef.current?.dispose();neighbourhoodRef.current=undefined;
      starsGpuRef.current = null; backgroundGpuRef.current = null; uploadedSourcesRef.current = undefined; uploadedBackgroundRef.current = null; };
  }, []);

  // At the reference epoch both solar assets already include the surveys.
  const needsDust = needsField || simulationTimeYears !== 0 || activePanel === "physics";
  useEffect(() => {
    if (!needsDust || surveys !== undefined) return;
    let cancelled = false;
    // Do not trace the entire catalogue twice on direct arrivals. A slow
    // download can still give way to an analytic preview while it finishes.
    const preview = window.setTimeout(() => setAllowPreview(true), 1400);
    void loadDustSurveys().then(data => { if (!cancelled) setSurveys(data); })
      .catch(() => { if (!cancelled) setSurveys(null); })
      .finally(() => window.clearTimeout(preview));
    return () => { cancelled = true; window.clearTimeout(preview); };
  }, [needsDust,surveys]);

  // An optical view at the reference site has a full resolution sky. Defer
  // the 3-D volume until an observation actually needs another line of sight.
  useEffect(() => {
    if (!needsField || galacticFieldCache || !backgroundGpuRef.current) return;
    let cancelled = false;
    void Promise.all([loadGalacticFieldCache(), loadDustSurveys().catch(()=>null)]).then(([cache]) => {
      if (!cancelled && backgroundGpuRef.current?.setFieldCache(cache)) setGalacticFieldCache(cache);
    }).catch(error => console.warn('Volume unavailable, using the analytic sky.', error));
    return () => { cancelled = true; };
  }, [needsField, galacticFieldCache]);

  const nearLens = Boolean(closeLens);
  const ambientLens=Boolean(nearbyHole && !closeLens);
  const animateDisc=!!nearbyHole && (ambientLens || (showDisc && blackHoleArtistic));
  useEffect(()=>{
    if(softwareStatus || !discFlowing||!animateDisc||atmospherePreset!=='space'||flight.moving)return;
    let frame=0,last=0;
    const animate=(now:number)=>{if(!document.hidden&&last)compactRendererRef.current?.animateDisc(Math.min(.1,(now-last)/1000)*discFlowSpeed);last=now;frame=requestAnimationFrame(animate);};
    frame=requestAnimationFrame(animate);return()=>cancelAnimationFrame(frame);
  },[softwareStatus,discFlowing,discFlowSpeed,animateDisc,atmospherePreset,flight.moving]);

  const relocateObserver = useCallback((positionParsec: Vector3, preserveTime=false) => {
    setEarthView(null);setLocalOffset(undefined);
    if(!preserveTime)setEncounter(null);
    const velocityKilometresPerSecond = circularVelocityAtPosition(positionParsec);
    observerDynamicsRef.current = { positionParsec, velocityKilometresPerSecond };
    observerEpochRef.current = { positionParsec, velocityKilometresPerSecond };
    setObserverPositionParsec(positionParsec);
    setObserverVelocityKilometresPerSecond(velocityKilometresPerSecond);
    if(!preserveTime){simulationTimeRef.current=0;setSimulationTimeYears(0);}
    setIsTimePlaying(false);
  }, []);

  const resetSimulationTime = useCallback(() => {
    if(simulationTimeYears!==0)setLocalOffset(undefined);
    const follow=encounter,base=follow?compactObjectsById.get(follow.id):undefined;
    const position=base&&follow?{x:base.positionParsec.x+follow.offset.x,y:base.positionParsec.y+follow.offset.y,z:base.positionParsec.z+follow.offset.z}:observerEpochRef.current.positionParsec;
    observerDynamicsRef.current = {...observerEpochRef.current,positionParsec:position};
    setObserverPositionParsec(position);
    setObserverVelocityKilometresPerSecond(observerEpochRef.current.velocityKilometresPerSecond);
    simulationTimeRef.current = 0;
    setSimulationTimeYears(0);
    setIsTimePlaying(false);
  }, [encounter,simulationTimeYears]);

  useEffect(() => {
    if (!isTimePlaying||earthActive) {
      animationTimeRef.current = null;
      accumulatedElapsedYearsRef.current = 0;
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
      return;
    }
    let previousUiUpdateMilliseconds = 0;
    const animate = (nowMilliseconds: number) => {
      const previousMilliseconds = animationTimeRef.current ?? nowMilliseconds;
      animationTimeRef.current = nowMilliseconds;
      const elapsedRealSeconds = Math.min(0.1, (nowMilliseconds - previousMilliseconds) / 1_000);
      const simulatedElapsedYears = elapsedRealSeconds * 10 ** timeSpeedPower * timeDirection;
      accumulatedElapsedYearsRef.current += simulatedElapsedYears;
      if (nowMilliseconds - previousUiUpdateMilliseconds >= 32 && simulatedElapsedYears !== 0) {
        previousUiUpdateMilliseconds = nowMilliseconds;
        const accumulatedElapsedYears = accumulatedElapsedYearsRef.current;
        accumulatedElapsedYearsRef.current = 0;
        const currentTime = simulationTimeRef.current;
        const nextTime = clamp(currentTime + accumulatedElapsedYears, -MAXIMUM_SIMULATION_TIME_YEARS, MAXIMUM_SIMULATION_TIME_YEARS);
        const appliedElapsedYears = nextTime - currentTime;
        simulationTimeRef.current = nextTime;
        const follow=encounter;
        if(follow){
          const object=compactObjectAtTime(compactObjectsById.get(follow.id)!,nextTime);
          const position={x:object.positionParsec.x+follow.offset.x,y:object.positionParsec.y+follow.offset.y,z:object.positionParsec.z+follow.offset.z};
          observerDynamicsRef.current={positionParsec:position,velocityKilometresPerSecond:object.velocityKilometresPerSecond};
          setObserverPositionParsec(position);setObserverVelocityKilometresPerSecond(object.velocityKilometresPerSecond);
        }else if (observerFollowsDynamics && appliedElapsedYears !== 0) {
          const nextObserverState = integratePhaseSpaceLeapfrog(observerDynamicsRef.current, appliedElapsedYears);
          observerDynamicsRef.current = nextObserverState;
          setObserverPositionParsec(nextObserverState.positionParsec);
          setObserverVelocityKilometresPerSecond(nextObserverState.velocityKilometresPerSecond);
        }
        setSimulationTimeYears(nextTime);
        if (Math.abs(nextTime) >= MAXIMUM_SIMULATION_TIME_YEARS) setIsTimePlaying(false);
      }
      animationFrameRef.current = requestAnimationFrame(animate);
    };
    animationFrameRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
      animationTimeRef.current = null;
    };
  }, [isTimePlaying, observerFollowsDynamics, timeDirection, timeSpeedPower,earthActive,encounter]);

  const setEarthTime = (settings: EarthSettings, centre = false, year=simulationTimeYears) => {
    const next = earthObservation(settings, year);
    setEarthView(next);
    if (centre) {
      setCamera({...resolveQuickView(next.sunDirection,camera,next.frame.zenith,false).camera, horizontalFieldOfViewDegrees:30});
    } else if (earthView && followEarth && !centreLocked && atmospherePreset!=="space") {
      setCamera(current=>turnInLocalFrame(current,earthView.frame,0,0,next.frame));
    }
  };
  const advanceEarth = useEffectEvent((elapsed: number) => {
    if (!earthSettings) return false;
    const utcMillis = clamp(earthSettings.utcMillis + elapsed, EARTH_MIN_DATE, EARTH_MAX_DATE);
    if (utcMillis!==earthSettings.utcMillis) setEarthTime({...earthSettings,utcMillis});
    if (utcMillis===EARTH_MIN_DATE || utcMillis===EARTH_MAX_DATE) {
      setIsTimePlaying(false);
      setNavigationNotice(language==='en'?'Calendar limit reached. Reverse the clock to continue.':'已到达地球日历边界，切换时间方向后可继续播放。');
      return false;
    }
    return true;
  });
  useEffect(()=>{
    if(!earthActive || !isTimePlaying) return;
    let frame=0, last=0;
    const animate=(now:number)=>{
      if (last && !advanceEarth(Math.min(100,now-last)*earthSpeed*timeDirection)) return;
      last=now;
      frame=requestAnimationFrame(animate);
    };
    frame=requestAnimationFrame(animate);
    return ()=>cancelAnimationFrame(frame);
  },[earthActive,isTimePlaying,earthSpeed,timeDirection]);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/yale-bright-stars.csv")
      .then((response) => {
        if (!response.ok) throw new Error("Bright-star catalogue could not be loaded.");
        return response.text();
      })
      .then((catalogue) => {
        if (cancelled) return;
        setObservedBrightStars(parseObservedBrightStarCatalog(catalogue));
        setCatalogueState("ready");
      })
      .catch(() => {
        if (!cancelled) setCatalogueState("failed");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/gaia/v1/magnitudes.bin")
      .then((response) => {
        if (!response.ok) throw new Error("Gaia catalogue could not be loaded.");
        return response.arrayBuffer();
      })
      .then((catalogue) => {
        if (cancelled) return;
        const magnitudes = new Float32Array(catalogue);
        for (const row of replacedGaiaRows) magnitudes[row-1]=NaN;
        setGaiaMagnitudes(magnitudes);
        setGaiaCatalogueState("ready");
      })
      .catch(() => {
        if (!cancelled) setGaiaCatalogueState("failed");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The compact index is enough to search while the first view loads.
  // Add measured Gaia positions in the local camera after first paint.
  const needSurvey = !includeModel || (inSurvey && !touring && observationMode!=='naked-eye' && !!skyPoints && !!skyComputation);
  useEffect(()=>{
    if (!needSurvey || fullGaia || gaiaLayerFailed) return;
    const controller = new AbortController();
    fetch('/data/gaia-dr3-bright-6d.bin',{signal:controller.signal,cache:'force-cache'})
      .then(response=>{
        if (!response.ok) throw new Error('Gaia positions unavailable');
        return response.arrayBuffer();
      }).then(buffer=>{
        if (controller.signal.aborted) return;
        const table = openGaiaBrightStarCatalog(buffer);
        setFullGaia({...table,excluded:replacedGaiaRows});
        setGaiaMagnitudes(previous=>{
          if (previous) return previous;
          const magnitudes=table.magnitudes();
          for (const row of replacedGaiaRows) magnitudes[row-1]=NaN;
          return magnitudes;
        });
        setGaiaCatalogueState('ready');
      }).catch(()=>{
        if (!controller.signal.aborted) setGaiaLayerFailed(true);
      });
    return ()=>controller.abort();
  },[needSurvey,fullGaia,gaiaLayerFailed]);

  // Only decode photos that actually project into the current field.
  const photoRequests = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    const requests = photoRequests.current;
    return () => {
      for (const image of requests.values()) image.onload = image.onerror = null;
      requests.clear();
    };
  }, []);
  const requestPhoto = useCallback((source: typeof deepSkyImageSources[number]) => {
    if (photoRequests.current.has(source.id)) return;
    const image = new Image();
    photoRequests.current.set(source.id, image);
    setPhotoStatus(current => current[source.id] === 'failed' ? {...current,[source.id]:'loading'} : current);
    image.decoding = 'async';
    const failed = () => {
      photoRequests.current.delete(source.id);
      setPhotoStatus(current => ({ ...current, [source.id]: 'failed' }));
    };
    image.onerror = failed;
    image.onload = () => {
      const maximumDimension = 1_536;
      const scale = Math.min(1, maximumDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const featheredImage = document.createElement("canvas");
      featheredImage.width = Math.max(1, Math.round(image.naturalWidth * scale));
      featheredImage.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const imageContext = featheredImage.getContext("2d", {willReadFrequently:true});
      if (!imageContext) return failed();
      imageContext.drawImage(image, 0, 0, featheredImage.width, featheredImage.height);
      const imageData = imageContext.getImageData(0, 0, featheredImage.width, featheredImage.height);
      const originalPixels = new Uint8ClampedArray(imageData.data);
      imageData.data.set(blendDeepSkyPhoto(originalPixels, featheredImage.width, featheredImage.height, "observational"));
      imageContext.putImageData(imageData,0,0);
      const immersiveImage = document.createElement("canvas");
      immersiveImage.width=featheredImage.width; immersiveImage.height=featheredImage.height;
      const immersiveContext=immersiveImage.getContext("2d");
      if (!immersiveContext) return failed();
      imageData.data.set(blendDeepSkyPhoto(originalPixels, featheredImage.width, featheredImage.height, "immersive"));
      immersiveContext.putImageData(imageData,0,0);
      const maskCanvas=document.createElement("canvas");maskCanvas.width=128;maskCanvas.height=Math.max(1,Math.round(128*featheredImage.height/featheredImage.width));
      const maskContext=maskCanvas.getContext("2d");if(!maskContext)return failed();
      maskContext.drawImage(featheredImage,0,0,maskCanvas.width,maskCanvas.height);
      const mask={width:maskCanvas.width,height:maskCanvas.height,pixels:maskContext.getImageData(0,0,maskCanvas.width,maskCanvas.height).data};
      deepSkyImagesRef.current.set(source.id, {observational:featheredImage, immersive:immersiveImage,mask});
      photoRequests.current.delete(source.id);
      setPhotoStatus(current => ({ ...current, [source.id]: 'ready' }));
    };
    image.src = source.imagePath;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const updateTerrainRenderer = () => {
      if (!planetTerrainImageRef.current || !planetGroundImageRef.current) return;
      terrainGpuRef.current?.dispose();
      terrainGpuRef.current = createTerrainGpuRenderer(planetTerrainImageRef.current, planetGroundImageRef.current, terrainCanvasRef.current ?? undefined);
    };
    const panorama = new window.Image();
    panorama.decoding = "async";
    panorama.onload = () => {
      if (cancelled) return;
      planetTerrainImageRef.current = panorama;
      const raster = document.createElement("canvas");
      raster.width = panorama.naturalWidth; raster.height = panorama.naturalHeight;
      const rasterContext = raster.getContext("2d", { willReadFrequently: true });
      if (rasterContext) {
        rasterContext.drawImage(panorama, 0, 0);
        planetPanoramaRasterRef.current = { width: raster.width, height: raster.height,
          pixels: rasterContext.getImageData(0, 0, raster.width, raster.height).data };
      }
      updateTerrainRenderer();
      setPlanetTerrainAssetVersion((version) => version + 1);
    };
    panorama.src = "/terrain/planet-terrain-panorama-v2.webp";

    const groundTexture = new window.Image();
    groundTexture.decoding = "async";
    groundTexture.onload = () => {
      if (cancelled) return;
      planetGroundImageRef.current = groundTexture;
      updateTerrainRenderer();
      const textureCanvas = document.createElement("canvas");
      textureCanvas.width = groundTexture.naturalWidth;
      textureCanvas.height = groundTexture.naturalHeight;
      const textureContext = textureCanvas.getContext("2d", {
        willReadFrequently: true,
      });
      if (!textureContext) return;
      textureContext.drawImage(groundTexture, 0, 0);
      const texturePixels = textureContext.getImageData(
        0,
        0,
        textureCanvas.width,
        textureCanvas.height,
      );
      planetGroundTextureRef.current = {
        pixels: texturePixels.data,
        width: textureCanvas.width,
        height: textureCanvas.height,
      };
      groundProjectionCacheKeyRef.current = "";
      setPlanetTerrainAssetVersion((version) => version + 1);
    };
    groundTexture.src = "/terrain/basalt-ground-texture-v1.webp";
    return () => {
      cancelled = true;
      terrainGpuRef.current?.dispose();
      terrainGpuRef.current = null;
    };
  }, []);

  const observerSpeedKilometresPerSecond = Math.hypot(
    observerVelocityKilometresPerSecond.x,
    observerVelocityKilometresPerSecond.y,
    observerVelocityKilometresPerSecond.z,
  );
  const observedCatalogueCount = observedStars.length + (gaiaMagnitudes ? gaiaMagnitudes.length-replacedGaiaRows.length : 0);
  const drawCurve = useCallback(
    (
      context: CanvasRenderingContext2D,
      directions: readonly Vector3[],
      width: number,
      height: number,
      colour: string,
      lineWidth: number,
    ) => {
      context.beginPath();
      let drawing = false;
      let previousX = 0;
      let previousY = 0;
      for (const direction of directions) {
        const projected = projectDirectionPerspective(
          direction,
          camera,
          width,
          height,
        );
        const discontinuity =
          drawing &&
          Math.hypot(projected.canvasX - previousX, projected.canvasY - previousY) >
            width * 0.18;
        if (!projected.visible || discontinuity) {
          drawing = false;
          continue;
        }
        if (!drawing) context.moveTo(projected.canvasX, projected.canvasY);
        else context.lineTo(projected.canvasX, projected.canvasY);
        drawing = true;
        previousX = projected.canvasX;
        previousY = projected.canvasY;
      }
      context.strokeStyle = colour;
      context.lineWidth = lineWidth;
      context.stroke();
    },
    [camera],
  );

  const scheduleDraw = useCallback(() => {
    if (drawRequestRef.current !== null) return;
    drawRequestRef.current = requestAnimationFrame(() => {
      drawRequestRef.current = null;
      try { latestDrawRef.current(); setRenderError(""); }
      catch (error) { console.error("Sky rendering failed", error); setRenderError("部分图层绘制失败，请刷新重试；错误已记录。"); }
    });
  }, []);
  useEffect(() => {
    const canvas=compactCanvasRef.current;
    canvas?.addEventListener('webglcontextlost',scheduleDraw);
    return ()=>canvas?.removeEventListener('webglcontextlost',scheduleDraw);
  },[scheduleDraw]);
  const retrySoftwareLens=()=>{
    compactRendererRef.current?.dispose();
    compactRendererRef.current=null;
    lensInitialisedRef.current=false;
    setSoftwareStatus(null);
    scheduleDraw();
  };
  const drawSky = useCallback((capturing = false) => {
    // Show every layer from the same completed observer position while the next
    // dust integral is pending. Never combine an old dust sky with new parallax.
    const displayLens=liveCompactObjects.map(object=>lensView(object,displayPosition,preciseEye?.id===object.id?preciseEye.offset:undefined)).filter(view=>view!==null).sort((a,b)=>b.strength-a.strength)[0]??null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(bounds.width * pixelRatio));
    const height = Math.max(1, Math.round(bounds.height * pixelRatio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    // Compile the lens renderer lazily. A resolved close-up covers the sky
    // itself, including all background starlight, so skip that full-screen pass.
    const candidate = scope === 'galaxy-prediction' && atmospherePreset === 'space'
      ? nearestResolvedCompact(liveCompactObjects,displayPosition,camera,width,height,preciseEye) : undefined;
    if (candidate && compactCanvasRef.current && !lensInitialisedRef.current) {
      lensInitialisedRef.current=true;
      compactRendererRef.current=createCompactGpuRenderer(compactCanvasRef.current);
      if(!compactRendererRef.current && compactSoftwareRef.current) {
        compactRendererRef.current=createSoftwareLens(compactSoftwareRef.current,setSoftwareStatus);
      }
      lensStarsKeyRef.current='';
      lensSkyRef.current=null;
    }
    const resolvedCompact = compactRendererRef.current ? candidate : undefined;
    const fullLens=!!encounter && !!resolvedCompact;
    const artisticCloseUp = fullLens && (blackHoleArtistic || !showDisc);
    if (displayLens) {
      displayLens.discEdgeFade=!encounter || artisticCloseUp;
      displayLens.resolved=!!resolvedCompact;
    }
    // The disc has its own exposure. Looking away returns to the observer's sky.
    const adaptation=!encounter && atmospherePreset==='space' && displayLens
      ? clamp(Math.log2(displayLens.strength*1400),0,5) : 0;
    const skyExposure=encounter && !resolvedCompact ? encounter.origin.view.exposure : displayExposureStops-adaptation;
    const starExposure=artisticCloseUp ? blackHoleSkyExposure : skyExposure;
    const sourceExposure=encounter?starExposure:displayExposureStops;
    const backgroundExposure=artisticCloseUp ? blackHoleSkyExposure-(showDisc?8.5:4) : skyExposure;
    const context = canvas.getContext("2d");
    if (!context) return;

    context.setTransform(1,0,0,1,0,0);
    context.globalCompositeOperation = "source-over"; context.globalAlpha = 1; context.filter = "none";
    context.clearRect(0, 0, width, height);
    deepSkyHitAreasRef.current=[];
    activeVolumeRef.current=undefined;
    const localRenderer=()=>{
      if(neighbourhoodRef.current===undefined && nearCanvasRef.current)
        neighbourhoodRef.current=createNeighbourhood(nearCanvasRef.current);
      return neighbourhoodRef.current;
    };
    const photoCanvas=photoCanvasRef.current;
    if(photoCanvas && (photoCanvas.width!==width || photoCanvas.height!==height)){photoCanvas.width=width;photoCanvas.height=height;}
    const photoContext=photoCanvas?.getContext("2d");
    if(photoContext){
      photoContext.setTransform(1,0,0,1,0,0);photoContext.globalAlpha=1;
      photoContext.clearRect(0,0,width,height);
    }

    const backgroundGpu = backgroundGpuRef.current;
    if (skyComputation && uploadedBackgroundRef.current !== skyComputation.pixels) {
      backgroundGpu?.setSky(skyComputation);
      uploadedBackgroundRef.current = skyComputation.pixels;
    }
    if (resolvedCompact) {
      const sky=skyComputation;
      const nearby=sky && Math.hypot(sky.position.x-displayPosition.x,sky.position.y-displayPosition.y,
        sky.position.z-displayPosition.z)<5;
      if (nearby && sky.pixels!==lensSkyRef.current) {
        compactRendererRef.current?.setSky(sky.pixels,sky.width,sky.height);
        lensSkyRef.current=sky.pixels;
      } else if (!nearby && lensSkyRef.current) {
        compactRendererRef.current?.setSky(new Uint8ClampedArray([0,0,0,255]),1,1);
        lensSkyRef.current=null;
      }
      if(!skyPoints && lensSourcesRef.current && lensStarsKeyRef.current) {
        compactRendererRef.current?.setStars(lensSourcesRef.current.fill(0));
        lensStarsKeyRef.current='';
      }
    }
    // Keep a constant view resolution during travel; stars retain their own
    // full-resolution layer. No 64/128px panorama is enlarged into this view.
    const backgroundWidth = Math.min(width,1600);
    const backgroundHeight = Math.max(1,Math.round(backgroundWidth*height/width));
    const backgroundOnGpu = !fullLens && scope === "galaxy-prediction" && !!(galacticFieldCache || skyComputation) && !!backgroundGpu?.render(camera, backgroundWidth, backgroundHeight,
      atmosphereZenith, sunDirection, sunAltitudeDegrees, atmospherePreset, observationMode, backgroundExposure, displayLens,earthActive?fieldPosition:displayPosition,galaxyColourGrade);
    if (skyBackgroundRef.current) skyBackgroundRef.current.style.visibility = backgroundOnGpu ? "visible" : "hidden";
    const starsGpu = starsGpuRef.current;
    if (skyPoints && preparedGalaxyPointSources && uploadedSourcesRef.current !== preparedGalaxyPointSources) {
      starsGpu?.setSources(preparedGalaxyPointSources, skyPoints.position, skyPoints.vertices, skyPoints.timeYears);
      lensStarsKeyRef.current='';
      uploadedSourcesRef.current = preparedGalaxyPointSources;
    }
    if(skyPoints && resolvedCompact && preparedGalaxyPointSources) {
      // A common source sphere supplies all rays in a small neighbourhood.
      // Do not repack half a million cells for every metre of local motion.
      const anchor=nearbyHole?.positionParsec??displayPosition;
      const cut=nearbyHole ? 0 : displayLens?.distance ?? 0;
      const key=[anchor.x,anchor.y,anchor.z,simulationTimeYears,sourceExposure,observationMode,galaxyColourGrade,cut].join('|');
      if(key!==lensStarsKeyRef.current) {
        lensSourcesRef.current=packLensStars({sources:[skyPoints.vertices, packStarVertices(preparedGalaxyPointSources,skyPoints.position)],
          origin:skyPoints.position,epoch:skyPoints.timeYears}, anchor,simulationTimeYears,cut,
          observationMode,sourceExposure,galaxyColourGrade==='immersive',lensSourcesRef.current);
        compactRendererRef.current?.setStars(lensSourcesRef.current);
        lensStarsKeyRef.current=key;
      }
    }
    const starsOnGpu = scope === "galaxy-prediction" && !!skyPoints && !!starsGpu?.render(camera,
      displayPosition, simulationTimeYears, width, height, pixelRatio, atmosphereZenith, atmospherePreset,
      observationMode, starExposure, sunAltitudeDegrees, scintillationTimeRef.current, scintillationActive, fullLens?null:displayLens,fullLens?(displayLens?.distance??0):0,galaxyColourGrade==='immersive');
    if (starCanvasRef.current) starCanvasRef.current.style.visibility = starsOnGpu ? "visible" : "hidden";

    if (scope === "galaxy-prediction" && !fullLens && !backgroundOnGpu) {
      const radianceWidth = isSkyDragging ? 240 : 480;
      const radianceHeight = Math.max(1, Math.round(radianceWidth * height / width));
      if (!radianceCanvasRef.current) radianceCanvasRef.current = document.createElement("canvas");
      const radianceCanvas = radianceCanvasRef.current;
      const projectionKey = [skyComputation?.id, skyComputation?.width, camera.azimuthDegrees, camera.elevationDegrees,
        camera.horizontalFieldOfViewDegrees, planetInclinationDegrees, atmospherePreset, observationMode, galaxyColourGrade,
        sunAltitudeDegrees, sunDirection.x, sunDirection.y, sunDirection.z, backgroundExposure, radianceWidth, radianceHeight].join("|");
      if (radianceCanvas.width !== radianceWidth || radianceCanvas.height !== radianceHeight) {
        radianceCanvas.width = radianceWidth; radianceCanvas.height = radianceHeight;
      }
      const radianceContext = radianceCanvas.getContext("2d");
      const cachedRadiance = skyComputation;
      if (radianceContext && cachedRadiance && backgroundProjectionKeyRef.current !== projectionKey) {
        const imageData = radianceContext.createImageData(
          radianceWidth,
          radianceHeight,
        );
        const viewPixels = projectGalacticAllSkyPixelsToView(
            cachedRadiance.pixels,
            cachedRadiance.width,
            cachedRadiance.height,
            camera,
            radianceWidth,
            radianceHeight,
            displayLens,
          );
        for (let offset = 0; offset < viewPixels.length; offset += 4) {
          for (let channel = 0; channel < 3; channel++) {
            const linear = (viewPixels[offset + channel] / 255) ** 2.2;
            viewPixels[offset + channel] = Math.round(255 * Math.min(1, linear * 2 ** backgroundExposure) ** (1 / 2.2));
          }
        }
        imageData.data.set(
          applyAtmosphereToViewPixels(
            viewPixels,
            camera,
            atmosphereZenith,
            sunDirection,
            sunAltitudeDegrees,
            atmospherePreset,
            observationMode,
            radianceWidth,
            radianceHeight,
          ),
        );
        radianceContext.putImageData(imageData, 0, 0);
        backgroundProjectionKeyRef.current = projectionKey;
      }
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      if (cachedRadiance) context.drawImage(radianceCanvas, 0, 0, width, height);
    } else if (scope !== "galaxy-prediction") {
      const background = context.createRadialGradient(
        width * 0.5,
        height * 0.48,
        0,
        width * 0.5,
        height * 0.48,
        Math.max(width, height) * 0.72,
      );
      background.addColorStop(0, "#071218");
      background.addColorStop(1, "#010406");
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);
    }

    let framedPhoto=false;
    if (
      scope === "galaxy-prediction" &&
      !fullLens && showDeepSkyImages &&
      photoContext &&
      observationMode === "camera"
    ) {
      // A near volume can surround the camera even when its centre has
      // crossed behind us. Cull the distant photographs independently.
      let blend=0;
      if(atmospherePreset==='space')for(const source of deepSkyImageSources){
        if(source.objectClass==='galaxy'&&!showExtragalactic)continue;
        const weight=volumeWeight(source,displayPosition);
        if(!weight)continue;
        const image=deepSkyImagesRef.current.get(source.id)?.[galaxyColourGrade];
        if(!image){if(!photoStatus[source.id])requestPhoto(source);continue;}
        const opacity=galaxyColourGrade==='immersive'?Math.sqrt(source.cameraOpacity):source.cameraOpacity;
        const gain=weight*opacity*(1-Math.exp(-(2**displayExposureStops)));
        if(localRenderer()?.volume(image,source,displayPosition,camera,photoContext,gain)){
          activeVolumeRef.current=source.id.replace(/-image$/,'');
          if(source.id===selectedDeepSky?.image?.id)framedPhoto=true;
          blend=weight;break;
        }
      }
      const projectedImages = projectDeepSkyImageSources(
        deepSkyImageSources,
        displayPosition,
        camera,
        width,
        height,
        enhanceDeepSkyScale,
      );
      for (const source of projectedImages) {
        if (source.objectClass === "galaxy" && !showExtragalactic) continue;
        const weight=source.id===activeVolumeRef.current+'-image'?blend:0;
        if(weight===1)continue;
        const altitudeDegrees = altitudeFromSkyDirection(source.skyDirection, atmosphereZenith);
        const atmosphereMagnitude = atmosphericExtinctionMagnitude(
          altitudeDegrees,
          atmospherePreset,
          observationMode,
        );
        if (!Number.isFinite(atmosphereMagnitude)) continue;
        const scaleMultiplier = enhanceDeepSkyScale ? 1+(1-weight)*(source.enhancedScaleMultiplier-1) : 1;
        const majorPixels = 2 * Math.hypot(source.imageRightCanvasX, source.imageRightCanvasY) * scaleMultiplier;
        const minorPixels = 2 * Math.hypot(source.imageDownCanvasX, source.imageDownCanvasY) * scaleMultiplier;
        if (majorPixels < 1 || minorPixels < 1) continue;
        const image = deepSkyImagesRef.current.get(source.id)?.[galaxyColourGrade];
        if (!image) {
          if (!photoStatus[source.id]) requestPhoto(source);
          continue;
        }
        const atmosphereTransmission = 10 **
          (-0.4 * (atmosphereMagnitude + daylightVisibilityPenaltyMagnitude(sunAltitudeDegrees, atmospherePreset)));
        const enlargementSurfaceBrightness = enhanceDeepSkyScale
          ? 1 / Math.sqrt(scaleMultiplier)
          : 1;
        photoContext.save();
        photoContext.transform(source.imageRightCanvasX*scaleMultiplier, source.imageRightCanvasY*scaleMultiplier,
          source.imageDownCanvasX*scaleMultiplier, source.imageDownCanvasY*scaleMultiplier, source.canvasX, source.canvasY);
        photoContext.globalCompositeOperation = "screen";
        const opacity = galaxyColourGrade === "immersive" ? Math.sqrt(source.cameraOpacity) : source.cameraOpacity;
        photoContext.globalAlpha = Math.min(1, (1-weight)*opacity * atmosphereTransmission * enlargementSurfaceBrightness
          * (1-Math.exp(-Math.pow(2,displayExposureStops))));
        photoContext.imageSmoothingEnabled = true;
        photoContext.imageSmoothingQuality = "high";
        photoContext.drawImage(image, -1, -1, 2, 2);
        if(source.id===selectedDeepSky?.image?.id && Math.max(majorPixels,minorPixels)>80*pixelRatio)framedPhoto=true;
        if(photoContext.globalAlpha>.004)deepSkyHitAreasRef.current.push({id:source.id.replace(/-image$/,""),x:source.canvasX,y:source.canvasY,
          rightX:source.imageRightCanvasX*scaleMultiplier,rightY:source.imageRightCanvasY*scaleMultiplier,
          downX:source.imageDownCanvasX*scaleMultiplier,downY:source.imageDownCanvasY*scaleMultiplier,shape:"photo",mask:deepSkyImagesRef.current.get(source.id)?.mask});
        photoContext.restore();
        if (showBenchmarkLabels) {
          context.fillStyle = "rgba(224, 235, 238, 0.82)";
          context.font = `${10 * pixelRatio}px system-ui, sans-serif`;
          context.fillText(
            t(source.displayName),
            source.canvasX + majorPixels * 0.52,
            source.canvasY - minorPixels * 0.46,
          );
        }
      }
    }

    if (scope === "galaxy-prediction" && !fullLens && showExtragalactic) {
      const galaxies = projectPreparedExtragalacticSources(
        preparedExtragalacticSources ?? [],
        camera,
        width,
        height,
        displayPosition,
      );
      const galaxyLimit = observationMode === "naked-eye"
        ? 6.2
        : observationMode === "dark-adapted"
          ? 7.1
          : observationMode === "near-infrared"
            ? 14
            : 15;
      context.globalCompositeOperation = "lighter";
      for (const galaxy of galaxies) {
        if (showDeepSkyImages && observationMode === "camera" && galaxy.id === "m31" && deepSkyImagesRef.current.has("m31-image")) continue;
        const altitudeDegrees = altitudeFromSkyDirection(galaxy.skyDirection, atmosphereZenith);
        const atmosphereMagnitude = atmosphericExtinctionMagnitude(
          altitudeDegrees,
          atmospherePreset,
          observationMode,
        );
        const observedMagnitude =
          galaxy.apparentVisualMagnitude +
          atmosphereMagnitude +
          daylightVisibilityPenaltyMagnitude(sunAltitudeDegrees, atmospherePreset);
        if (!Number.isFinite(observedMagnitude) || observedMagnitude > galaxyLimit) continue;
        const physicalMajorPixels = 2 * Math.hypot(galaxy.majorCanvasX, galaxy.majorCanvasY);
        const isCatalogued = galaxy.evidence === "catalogued-local-group";
        const majorPixels = Math.max(physicalMajorPixels, isCatalogued ? 2.2 * pixelRatio : 0.65 * pixelRatio);
        const axisScale = majorPixels / Math.max(1e-9, physicalMajorPixels);
        if(isCatalogued)deepSkyHitAreasRef.current.push({id:galaxy.id,x:galaxy.canvasX,y:galaxy.canvasY,
          rightX:galaxy.majorCanvasX*axisScale,rightY:galaxy.majorCanvasY*axisScale,
          downX:galaxy.minorCanvasX*axisScale,downY:galaxy.minorCanvasY*axisScale,shape:"ellipse"});
        const integratedSignal = clamp(
          1 - Math.exp(-(isCatalogued ? 12 : 5) * fluxRatioFromMagnitudeDifference(observedMagnitude)),
          0.02,
          0.9,
        );
        const saturation = observationMode === "dark-adapted" ? 0.08 : observationMode === "naked-eye" ? 0.25 : galaxyColourGrade === "observational" ? 0.55 : 1;
        const colourResponse = (rgb:readonly number[]) => {
          const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
          return rgb.map(channel=>Math.round(255*clamp(luminance+(channel-luminance)*saturation,0,1)));
        };
        const [red, green, blue] = colourResponse(galaxy.colour);
        context.save();
        context.transform(galaxy.majorCanvasX*axisScale, galaxy.majorCanvasY*axisScale,
          galaxy.minorCanvasX*axisScale, galaxy.minorCanvasY*axisScale, galaxy.canvasX, galaxy.canvasY);
        const halo = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        const coreColour = colourResponse(galaxy.morphology === "elliptical" ? [1, 213/255, 166/255] : [1, 225/255, 188/255]);
        halo.addColorStop(0, `rgba(${coreColour[0]}, ${coreColour[1]}, ${coreColour[2]}, ${0.7 * integratedSignal})`);
        halo.addColorStop(0.16, `rgba(${red}, ${green}, ${blue}, ${0.48 * integratedSignal})`);
        halo.addColorStop(galaxy.morphology === "irregular" ? 0.58 : 0.76, `rgba(${red}, ${green}, ${blue}, ${0.15 * integratedSignal})`);
        halo.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
        context.fillStyle = halo;
        context.beginPath();
        context.arc(0, 0, 1, 0, Math.PI * 2);
        context.fill();
        if (isCatalogued && galaxy.morphology === "spiral" && majorPixels > 15 * pixelRatio) {
          context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${0.12 * integratedSignal})`;
          context.lineWidth = Math.max(0.015, 0.8 / majorPixels);
          for (const handedness of [-1, 1]) {
            context.beginPath();
            for (let step = 0; step <= 30; step += 1) {
              const theta = handedness * (0.45 + step * 0.19);
              const radius = 0.08 + step * 0.025;
              const x = Math.cos(theta) * radius;
              const y = Math.sin(theta) * radius;
              if (step === 0) context.moveTo(x, y);
              else context.lineTo(x, y);
            }
            context.stroke();
          }
        }
        context.restore();
        if (showBenchmarkLabels && isCatalogued && galaxy.displayName) {
          context.globalCompositeOperation = "source-over";
          context.fillStyle = "rgba(220, 230, 231, 0.72)";
          context.font = `${9 * pixelRatio}px system-ui, sans-serif`;
          context.fillText(t(galaxy.displayName), galaxy.canvasX + majorPixels * 0.55 + 5 * pixelRatio, galaxy.canvasY - 4 * pixelRatio);
          context.globalCompositeOperation = "lighter";
        }
      }
      context.globalCompositeOperation = "source-over";
    }

    if (showCoordinateGrid) {
      for (let longitude = -180; longitude < 180; longitude += 30) {
        const directions = [];
        for (let latitude = -88; latitude <= 88; latitude += 2) {
          directions.push(directionFromLongitudeLatitude(longitude, latitude));
        }
        drawCurve(context, directions, width, height, "rgba(116, 157, 171, 0.16)", pixelRatio * 0.7);
      }
      for (let latitude = -75; latitude <= 75; latitude += 15) {
        const directions = [];
        for (let longitude = -180; longitude <= 180; longitude += 2) {
          directions.push(directionFromLongitudeLatitude(longitude, latitude));
        }
        drawCurve(context, directions, width, height, "rgba(116, 157, 171, 0.13)", pixelRatio * 0.7);
      }
    }

    if (showGalacticPlane) {
      const planeDirections = [];
      for (let longitude = -180; longitude <= 180; longitude += 1) {
        planeDirections.push(directionFromLongitudeLatitude(longitude, 0));
      }
      drawCurve(context, planeDirections, width, height, "rgba(235, 172, 93, 0.5)", pixelRatio);
    }

    if (!skyPoints) canvasField.current = null;
    if (!starsOnGpu && !fullLens && skyPoints && canvasField.current?.vertices !== skyPoints.vertices) {
      canvasField.current = {vertices:skyPoints.vertices, points:unpackStellarField(skyPoints.vertices,skyPoints.position,skyPoints.timeYears,skyPoints.gaiaRows)};
    }
    const projectedSources = starsOnGpu || fullLens ? [] :
      scope === "galaxy-prediction"
        ? projectPreparedGalaxyPointSources(
            (preparedGalaxyPointSources ?? []).concat(canvasField.current?.points ?? []),
            camera,
            width,
            height,
            displayPosition,
            simulationTimeYears,
            displayLens,
          )
        : projectNumericalBenchmark(
            numericalBenchmarkEmitters,
            displayPosition,
            camera,
            width,
            height,
          );
    const daylightPenalty = daylightVisibilityPenaltyMagnitude(
      sunAltitudeDegrees,
      atmospherePreset,
    );
    const limitingMagnitude =
      scope === "numerical-benchmark"
        ? 13.5
        : observationMode === "camera"
          ? 12.4
          : observationMode === "near-infrared"
            ? 12
          : observationMode === "dark-adapted"
            ? 7.1
            : 6.2;
    const pointResponseGain =
      observationMode === "camera"
        ? 154
        : observationMode === "near-infrared"
          ? 178
        : observationMode === "dark-adapted"
          ? 155
          : 105;
    context.globalCompositeOperation = "lighter";
    const visibleSources: Array<{
      source: (typeof projectedSources)[number];
      index: number;
      observedMagnitude: number;
      detectorSignal: number;
      scintillation: number;
      red: number;
      green: number;
      blue: number;
    }> = [];
    projectedSources.forEach((source, index) => {
      const altitudeDegrees = source.skyDirection
        ? altitudeFromSkyDirection(source.skyDirection, atmosphereZenith)
        : 90;
      const atmosphereMagnitude = atmosphericExtinctionMagnitude(
        altitudeDegrees,
        atmospherePreset,
        observationMode,
      );
      const observedMagnitude =
        source.apparentVisualMagnitude + atmosphereMagnitude + daylightPenalty;
      if (!Number.isFinite(observedMagnitude) || observedMagnitude > limitingMagnitude) return;
      const relativeFlux = fluxRatioFromMagnitudeDifference(
        observedMagnitude,
      );
      const energy = pointResponseGain * 2 ** starExposure * relativeFlux;
      const detectorSignal = energy / (1 + energy);
      const whiteMix = observationMode === "dark-adapted"
        ? 0.72
        : observationMode === "naked-eye"
          ? clamp(0.64 - 0.12 * detectorSignal, 0.52, 0.64)
          : observationMode === "near-infrared" ? 0.29 - 0.17 * detectorSignal
          : galaxyColourGrade === "immersive" ? 0.06 - 0.04 * detectorSignal : 0.52 - 0.18 * detectorSignal;
      const displayedLinearRgb = observationMode === "near-infrared"
        ? [1, 0.56 + source.linearRgb[0] * 0.18, 0.72 + source.linearRgb[2] * 0.12]
        : observationMode === "camera" && galaxyColourGrade === "immersive"
          ? source.linearRgb.map(c => c ** 1.42) : source.linearRgb;
      const [red, green, blue] = displayedLinearRgb.map((channel) =>
        linearChannelToDisplay(whiteMix + (1 - whiteMix) * channel),
      );
      const scintillation = scintillationActive ? stellarScintillation(scintillationTimeRef.current,
        starScintillationPhase(source.id,index), altitudeDegrees, atmospherePreset, observationMode) : 1;
      visibleSources.push({ source, index, observedMagnitude, detectorSignal, scintillation, red, green, blue });
    });

    for (const visible of visibleSources) {
      const { source, detectorSignal, scintillation, red, green, blue } = visible;
      const coreOpacity = clamp(detectorSignal ** 0.45 * scintillation, 0, 1);
      const wing = observationMode === "camera" ? detectorSignal / (26 - 25 * detectorSignal) : 0;
      const coreSize = Math.max(1, pixelRatio * (0.55 + 0.85 * detectorSignal ** 2 + 0.82 * wing));
      context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${coreOpacity})`;
      context.beginPath();
      context.arc(source.canvasX, source.canvasY, coreSize * 0.55, 0, Math.PI * 2);
      context.fill();
    }

    const brightSources = [...visibleSources]
      .sort((first, second) => second.detectorSignal - first.detectorSignal)
      .slice(0, 48);
    for (const visible of brightSources) {
      const { source, detectorSignal, scintillation, red, green, blue } = visible;
      if (detectorSignal > 0.16) {
        const haloRadius = (2 + 4.4 * detectorSignal ** 0.62) * pixelRatio;
        const halo = context.createRadialGradient(source.canvasX, source.canvasY, 0, source.canvasX, source.canvasY, haloRadius);
        halo.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${0.42 * detectorSignal ** 0.72 * scintillation})`);
        halo.addColorStop(0.22, `rgba(${red}, ${green}, ${blue}, ${0.12 * detectorSignal ** 0.72 * scintillation})`);
        halo.addColorStop(0.52, `rgba(${red}, ${green}, ${blue}, ${0.024 * detectorSignal ** 0.72 * scintillation})`);
        halo.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
        context.fillStyle = halo;
        context.fillRect(source.canvasX - haloRadius, source.canvasY - haloRadius, haloRadius * 2, haloRadius * 2);
      }
    }

    if (observationMode === "camera" || observationMode === "near-infrared") {
      for (const visible of brightSources.slice(0, 8)) {
        const { source, detectorSignal, red, green, blue } = visible;
        if (detectorSignal <= 0.94) continue;
        const spikeLength = (3 + 6 * detectorSignal) * pixelRatio;
        context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${0.11 * detectorSignal})`;
        context.lineWidth = Math.max(0.5, pixelRatio * 0.55);
        context.beginPath();
        context.moveTo(source.canvasX - spikeLength, source.canvasY);
        context.lineTo(source.canvasX + spikeLength, source.canvasY);
        context.moveTo(source.canvasX, source.canvasY - spikeLength);
        context.lineTo(source.canvasX, source.canvasY + spikeLength);
        context.stroke();
      }
    }

    for (const visible of visibleSources) {
      const { source, index } = visible;
      const shouldLabelBenchmark =
        scope === "numerical-benchmark" &&
        showBenchmarkLabels &&
        !source.id.startsWith("field-");
      if (shouldLabelBenchmark) {
        context.globalCompositeOperation = "source-over";
        context.fillStyle = "rgba(211, 225, 227, 0.76)";
        context.font = `${10 * pixelRatio}px system-ui, sans-serif`;
        context.fillText(
          t(`方向核验源 ${String(index + 1).padStart(2, "0")}`),
          source.canvasX + 8 * pixelRatio,
          source.canvasY - 7 * pixelRatio,
        );
        context.globalCompositeOperation = "lighter";
      }
    }
    context.globalCompositeOperation = "source-over";

    const disc=scope==='galaxy-prediction'&&!fullLens&&atmospherePreset==='space'
      ?resolvedStar(destinations,displayPosition,camera,width,height):undefined;
    if (scope === "galaxy-prediction" && !fullLens) {
      const labelledSources=namedPreparedStars.filter(source=>source.id!==disc?.id && (showBenchmarkLabels||source.id==='sun'));
      const namedStars = projectPreparedGalaxyPointSources(labelledSources, camera, width, height, displayPosition, simulationTimeYears, displayLens);
      drawObservedStarLabels(context, namedStars, pixelRatio, width, height, atmosphereZenith, atmospherePreset, observationMode, sunAltitudeDegrees, language);
    }
    const surfaceActive=disc&&localRenderer()?.surface(disc,camera,width,height);
    if(nearCanvasRef.current)nearCanvasRef.current.style.visibility=surfaceActive?'visible':'hidden';
    const now=performance.now();
    const flowSeconds=flight.moving&&discFlowing&&flightDiscTimeRef.current
      ? Math.min(.1,(now-flightDiscTimeRef.current)/1000)*discFlowSpeed : 0;
    flightDiscTimeRef.current=flight.moving&&resolvedCompact?now:0;
    if(resolvedCompact&&!encounter){
      const {massSolar,spin}=resolvedCompact,key=[massSolar,spin,blackHoleAccretionLog].join('|');
      if(meteringRef.current?.key!==key)meteringRef.current={
        key,stops:kerrCameraExposure(massSolar,spin,10**blackHoleAccretionLog,true)};
    }
    const compactActive=compactRendererRef.current?.render(resolvedCompact ? {
      object:resolvedCompact,observer:displayPosition,camera,width:backgroundWidth,height:backgroundHeight,
      exposure:displayExposureStops+(encounter?0:meteringRef.current?.stops??0),
      starGain:2**(-adaptation),flowSeconds,
      ratio:10**blackHoleAccretionLog,bolometric:!encounter || blackHoleBolometric,
      artistic:!encounter || blackHoleArtistic,backgroundExposure,ambient:!encounter,
      relativeOffset:preciseEye?.id===resolvedCompact.id ? preciseEye.offset : undefined,
      showDisc:!encounter || showDisc,preview:!capturing && (isSkyDragging || adjustingLens || flight.moving),
      grid:!!encounter && !showDisc && lensGrid,
    } : null);
    const software=compactRendererRef.current?.software;
    if (resolvedCompact && !compactActive && !software && compactSoftwareRef.current) {
      // Float render targets can fail on resize or when the GPU context is lost.
      // Replay sky and star uploads on the next frame without moving the camera.
      compactRendererRef.current?.dispose();
      compactRendererRef.current=createSoftwareLens(compactSoftwareRef.current,setSoftwareStatus);
      lensStarsKeyRef.current='';
      lensSkyRef.current=null;
      setSoftwareStatus(compactRendererRef.current?'tracing':'failed');
      scheduleDraw();
    }
    if(compactCanvasRef.current)compactCanvasRef.current.style.visibility=compactActive&&!software?'visible':'hidden';
    if(compactSoftwareRef.current)compactSoftwareRef.current.style.visibility=compactActive&&software?'visible':'hidden';
    const body=compactActive?resolvedCompact?.id:surfaceActive?disc?.id:activeVolumeRef.current;
    if(!capturing && drawnModelRef.current!==body){
      drawnModelRef.current=body;
      setDrawnModelId(body);
    }
    const selectedObjectPosition=selectedStar?pointSourcePositionAtTime(selectedStar,simulationTimeYears):selectedDeepSky?.positionParsec??selectedCompact?.positionParsec;
    if(!capturing&&scope==="galaxy-prediction"&&selectedObjectPosition&&!framedPhoto&&!resolvedCompact&&!(earthActive&&selectedStar?.id==='sun')){
      const direction={x:selectedObjectPosition.x-displayPosition.x,y:selectedObjectPosition.y-displayPosition.y,z:selectedObjectPosition.z-displayPosition.z};
      const projected=Math.hypot(direction.x,direction.y,direction.z)>1e-8?projectDirectionPerspective(direction,camera,width,height):null;
      if(projected?.visible){
        context.save();context.strokeStyle="rgba(165,211,250,0.9)";context.lineWidth=pixelRatio;
        const radius=(selectedDeepSky?18:10)*pixelRatio;
        context.beginPath();context.arc(projected.canvasX,projected.canvasY,radius,0,Math.PI*2);context.stroke();context.restore();
      }
    }

    if (earthView ? (atmospherePreset === "space" || sunAltitudeDegrees > -earthView.angularRadiusDegrees) : atmospherePreset !== "space" && sunAltitudeDegrees > -12) {
      const projectedSun = projectDirectionPerspective(
        sunDirection,
        camera,
        width,
        height,
      );
      if (projectedSun.visible) {
        const focalLengthPixels = width /
          (2 * Math.tan((camera.horizontalFieldOfViewDegrees * Math.PI) / 360));
        const solarRadiusPixels = Math.max(
          1.2 * pixelRatio,
          focalLengthPixels * Math.tan(degreesToRadians(earthView?.angularRadiusDegrees??0.266)),
        );
        const daylightStrength = clamp((sunAltitudeDegrees + 12) / 42, 0, 1);
        const glowRadius = solarRadiusPixels * (earthView?(atmospherePreset==='space'?2.5:8):12 + 25 * daylightStrength);
        const glow = context.createRadialGradient(
          projectedSun.canvasX,
          projectedSun.canvasY,
          0,
          projectedSun.canvasX,
          projectedSun.canvasY,
          glowRadius,
        );
        glow.addColorStop(0, `rgba(255, 246, 220, ${0.72 + 0.2 * daylightStrength})`);
        glow.addColorStop(0.08, `rgba(255, 209, 138, ${0.24 + 0.16 * daylightStrength})`);
        glow.addColorStop(1, "rgba(255, 173, 95, 0)");
        context.fillStyle = glow;
        context.fillRect(
          projectedSun.canvasX - glowRadius,
          projectedSun.canvasY - glowRadius,
          glowRadius * 2,
          glowRadius * 2,
        );
        if (earthView || sunAltitudeDegrees >= -0.8) {
          const disc=context.createRadialGradient(projectedSun.canvasX,projectedSun.canvasY,0,projectedSun.canvasX,projectedSun.canvasY,solarRadiusPixels);
          disc.addColorStop(0,'#fffdf0');disc.addColorStop(.8,'#fff4cb');disc.addColorStop(1,'#f1ce84');
          context.fillStyle = disc;
          context.beginPath();
          context.arc(
            projectedSun.canvasX,
            projectedSun.canvasY,
            solarRadiusPixels,
            0,
            Math.PI * 2,
          );
          context.fill();
          if(earthView){
            context.save();context.font=`${13*pixelRatio}px system-ui`;context.fillStyle='#ffecc1';
            context.fillText(language==='en'?'Sun':'太阳',projectedSun.canvasX+solarRadiusPixels+8*pixelRatio,projectedSun.canvasY-6*pixelRatio);
            if(selectedStar?.id==='sun'){context.strokeStyle='rgba(255,232,182,.65)';context.lineWidth=pixelRatio;context.beginPath();context.arc(projectedSun.canvasX,projectedSun.canvasY,solarRadiusPixels+5*pixelRatio,0,Math.PI*2);context.stroke();}
            context.restore();
          }
        }
      }
    }

    if (terrainCanvasRef.current) terrainCanvasRef.current.style.visibility = "hidden";
    if (atmospherePreset !== "space" && planetTerrainAssetVersion > 0) {
      const daylightStrength = clamp((sunAltitudeDegrees + 12) / 42, 0, 1);
      const terrainGpu = terrainGpuRef.current;
      const terrainWidth = Math.min(width,isSkyDragging ? 1280 : 1920);
      const terrainHeight = Math.max(1,Math.round(terrainWidth*height/width));
      if (terrainGpu?.render(camera, terrainWidth, terrainHeight, planetInclinationDegrees, daylightStrength, displayExposureStops,earthView?.frame)) {
        if (terrainCanvasRef.current) terrainCanvasRef.current.style.visibility = "visible";
      } else if (planetPanoramaRasterRef.current && planetGroundTextureRef.current) {
        // Identical geometry on devices that cannot create a graphics context.
        const projectionWidth = isSkyDragging ? 240 : 640;
        const projectionHeight = Math.max(1, Math.round(projectionWidth * height / width));
        const groundCacheKey = [camera.azimuthDegrees, camera.elevationDegrees, camera.horizontalFieldOfViewDegrees,
          projectionWidth, projectionHeight, planetInclinationDegrees, earthSettings?.utcMillis,earthSettings?.latitudeDegrees,earthSettings?.longitudeDegrees, daylightStrength, displayExposureStops].join("|");
        if (!groundProjectionCanvasRef.current) groundProjectionCanvasRef.current = document.createElement("canvas");
        const projectionCanvas = groundProjectionCanvasRef.current;
        if (groundProjectionCacheKeyRef.current !== groundCacheKey) {
          projectionCanvas.width = projectionWidth; projectionCanvas.height = projectionHeight;
          const projectionContext = projectionCanvas.getContext("2d");
          if (projectionContext) {
            const pixels = projectPlanetTerrainPixels(planetPanoramaRasterRef.current, planetGroundTextureRef.current,
              camera, projectionWidth, projectionHeight, planetInclinationDegrees, daylightStrength, displayExposureStops,earthView?.frame);
            const raster = projectionContext.createImageData(projectionWidth, projectionHeight);
            raster.data.set(pixels); projectionContext.putImageData(raster, 0, 0);
            groundProjectionCacheKeyRef.current = groundCacheKey;
          }
        }
        context.drawImage(projectionCanvas, 0, 0, width, height);
      }
    }
  }, [displayPosition,fieldPosition,earthSettings,earthView,earthActive,atmospherePreset, atmosphereZenith, camera, displayExposureStops, planetInclinationDegrees, simulationTimeYears, skyComputation, skyPoints, photoStatus, requestPhoto, drawCurve, enhanceDeepSkyScale, galaxyColourGrade, isSkyDragging, observationMode, planetTerrainAssetVersion, preparedExtragalacticSources, preparedGalaxyPointSources, namedPreparedStars, selectedStar, selectedDeepSky, selectedCompact, scope, showBenchmarkLabels, showDeepSkyImages, showCoordinateGrid, showExtragalactic, showGalacticPlane, sunAltitudeDegrees, sunDirection, language, t, scintillationActive, blackHoleAccretionLog, blackHoleBolometric, blackHoleArtistic, blackHoleSkyExposure, liveCompactObjects, destinations, encounter, nearbyHole, preciseEye, flight.moving, discFlowing, discFlowSpeed, showDisc, adjustingLens, lensGrid, galacticFieldCache, scheduleDraw]);

  useEffect(() => { latestDrawRef.current = drawSky; scheduleDraw(); }, [drawSky, scheduleDraw]);
  useEffect(() => {
    if (!scintillationActive) return;
    let frame: number | null = null, lastFrame = 0, lastFallback = 0;
    const animate = (milliseconds: number) => {
      if (document.hidden) { frame = null; return; }
      if (milliseconds-lastFrame >= 1000/30) {
        lastFrame = milliseconds; scintillationTimeRef.current = milliseconds/1000;
        // Only the star layer changes: leave dust, terrain and photographs cached.
        const gpu = starsGpuRef.current;
        const drawn = starCanvasRef.current?.style.visibility === 'visible' && gpu?.animateAtmosphere(scintillationTimeRef.current);
        if (!drawn && milliseconds-lastFallback >= 1000/12) { lastFallback = milliseconds; scheduleDraw(); }
      }
      frame = requestAnimationFrame(animate);
    };
    const visibilityChanged = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = document.hidden ? null : requestAnimationFrame(animate);
    };
    visibilityChanged(); document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', visibilityChanged);
    };
  }, [scintillationActive, scheduleDraw]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resizeObserver = new ResizeObserver(scheduleDraw);
    resizeObserver.observe(canvas);
    return () => { resizeObserver.disconnect(); if (drawRequestRef.current !== null) cancelAnimationFrame(drawRequestRef.current); drawRequestRef.current = null; };
  }, [scheduleDraw]);

  const dismissWelcome = () => {
    setWelcome(false);
    try { rememberObservationTutorial(window.localStorage); } catch { /* session only */ }
  };
  const startTutorial=()=>{flight.end();if(encounter)restoreSite(encounter.origin);setWelcome(false);cancelSkyPointer();setIsTimePlaying(false);setMinimalInterface(false);setSearchOpen(false);setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);setActivePanel(null);setTutorialStep(0);};
  const changeTutorialStep=(step:number)=>{setViewSection('light');setActivePanel(observationTutorialSteps[step].panel);setTutorialStep(step);};
  const finishTutorial=()=>{try{rememberObservationTutorial(window.localStorage);}catch{/* Storage may be disabled. */}setTutorialStep(null);setActivePanel(null);canvasRef.current?.focus();};
  const toggleCentreLock=()=>{
    cancelSkyPointer();
    if(encounter)restoreSite(encounter.origin);
    if(centreLocked){setCamera({azimuthDegrees:camera.azimuthDegrees,elevationDegrees:camera.elevationDegrees,horizontalFieldOfViewDegrees:camera.horizontalFieldOfViewDegrees});setCentreLocked(false);setNavigationNotice("已解除中心锁定，保留当前视角。可以继续拖动转向。");}
    else{setCentreLocked(true);setNavigationNotice(en?"Tracking the Galactic Centre. Drag the sky to look around freely.":"已锁定银心。拖动星空即可解除锁定，自由转向。");}
  };

  const closeSearch=()=>{setSearchOpen(false);searchButtonRef.current?.focus();};
  const horizon = earthView && atmospherePreset !== 'space'
    ? horizonCoordinates(createCameraBasis(camera).forward, earthView.frame) : null;
  const heading = horizon?.azimuthDegrees ?? camera.azimuthDegrees;
  const altitude = horizon?.altitudeDegrees ?? camera.elevationDegrees;
  const headingLabel = horizon ? t("方位角 ") : (language==='en'?'Gal. lon. ':'银经 ');
  const altitudeLabel = horizon ? (language==='en'?'Altitude ':'地平高度 ') : (language==='en'?'Gal. lat. ':'银纬 ');
  const takePhoto = (output: HTMLCanvasElement) => {
    const view = canvasRef.current;
    if (!view) return false;
    drawSky(true);
    scheduleDraw();
    const station = tourIndex === null ? null : tourStops[tourIndex];
    const visible = (id:string) => deepSkyHitAreasRef.current.some(area=>area.id===id);
    const title = drawnModel ? (en?drawnModel.nameEn:drawnModel.name)+' · '+modelLabel(drawnModel,en)
      : station && visible(station.id) ? station.name[language]
      : selectedDeepSky && visible(selectedDeepSky.id) ? (language==='en' ? selectedDeepSky.nameEn ?? t(selectedDeepSky.name) : selectedDeepSky.name)
      : closeLens ? (language==='en' ? closeLens.nameEn : closeLens.name)
      : t("银河夜航");
    const field = camera.horizontalFieldOfViewDegrees;
    const info = [scope === 'galaxy-prediction' ? 'GALACTIC NIGHTFLIGHT' : 'NUMERICAL BENCHMARK',
      `${t('视场角 ')}${fieldLabel(field)}`,
      `${headingLabel}${heading.toFixed(1)}°`,
      `${altitudeLabel}${altitude.toFixed(1)}°`].join('  ·  ');
    const lenses=[compactCanvasRef.current,compactSoftwareRef.current];
    return captureSky(output, [skyBackgroundRef.current,...(encounter?lenses:[]),view,
      photoCanvasRef.current,starCanvasRef.current,nearCanvasRef.current,...(encounter?[]:lenses),terrainCanvasRef.current],
      photoCanvasRef.current, view, deepSkyHitAreasRef.current, title, info,activeVolumeRef.current);
  };
  const saveView = ():SkyView => ({
    position:observerPositionParsec,local:localOffset,camera,year:simulationTimeYears,
    epoch:observerEpochRef.current.positionParsec,velocity:observerVelocityKilometresPerSecond,
    mode:observationMode,grade:galaxyColourGrade,atmosphere:atmospherePreset,
    exposure:displayExposureStops,inclination:planetInclinationDegrees,
    sunAltitude:localSunAltitudeDegrees,sunAzimuth:sunAzimuthDegrees,
    model:includeModel,galaxies:showExtragalactic,images:showDeepSkyImages,
    enlarge:enhanceDeepSkyScale,grid:showCoordinateGrid,plane:showGalacticPlane,
    labels:showBenchmarkLabels,twinkle:scintillationEnabled,locked:centreLocked,orbit:observerFollowsDynamics,
  });
  const currentViewLink = () => {
    if (!encounter || !closeLens) return observationLink(window.location.href,language,saveView(),selectedDeepSkyId);
    const origin=encounter.origin.earth ? new URL(window.location.pathname,window.location.origin).href
      : observationLink(window.location.href,language,encounter.origin.view);
    return lensLink(origin,{id:closeLens.id,tilt:encounter.tilt,style:lensStyle,spin:closeLens.spin,
      accretion:blackHoleAccretionLog,sky:blackHoleSkyExposure,grid:lensGrid,camera:discCamera(closeLens,camera,false),exposure:displayExposureStops,
      year:simulationTimeYears!==encounter.origin.view.year ? simulationTimeYears : undefined});
  };
  // Replace the current entry at an object boundary, then coalesce wheel,
  // pinch and exposure changes. Never serialise a topocentric observing site.
  const viewedId=closeLens?.id ?? selectedDeepSkyId ?? (flight.active?'flight':null);
  const lastViewedId=useRef<string|null>(null);
  const syncObjectLink=useEffectEvent(()=>{
    const url=new URL(window.location.href);
    const clean=new URL(url.pathname,url.origin);
    if(language==='en')clean.searchParams.set('lang','en');
    const href=earthActive || encounter?.origin.earth ? clean.href : currentViewLink();
    if(href!==url.href)window.history.replaceState(window.history.state,'',href);
  });
  useEffect(()=>{
    if(!viewReady)return;
    const changed=lastViewedId.current!==viewedId;
    lastViewedId.current=viewedId;
    if(touring)return;
    if(changed){syncObjectLink();return;}
    if(!viewedId || flight.moving || isSkyDragging || adjustingLens || isTimePlaying || isPositionScrubbing)return;
    const timer=window.setTimeout(syncObjectLink,180);
    return ()=>window.clearTimeout(timer);
  },[viewReady,touring,viewedId,flight.moving,camera,isSkyDragging,adjustingLens,isTimePlaying,isPositionScrubbing,
    earthActive,language,galaxyColourGrade,displayExposureStops,closeLens?.spin,encounter?.tilt,
    blackHoleAccretionLog,lensStyle,blackHoleSkyExposure,lensGrid,simulationTimeYears]);
  const departure = (kind:Departure['kind']):Departure => ({
    kind,view:saveView(),earth:earthSettings,current:observerDynamicsRef.current,epoch:observerEpochRef.current,
  });
  const beginFlight=()=>{
    if(!tripOrigin)setTripOrigin(encounter?.origin ?? (selectedCompactId ? markedFrom.current : null) ?? departure('disc'));
    setWelcome(false);setSearchOpen(false);setActivePanel(null);setNavigationNotice('');
    setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);markedFrom.current=null;
    setIsTimePlaying(false);setObserverFollowsDynamics(false);setCentreLocked(false);setScope('galaxy-prediction');
    setEarthView(null);setAtmospherePreset('space');
    setCamera({...camera,upDirection:camera.upDirection?createCameraBasis(camera).up:undefined});
    if(earthActive)relocateObserver(observerPositionParsec,true);
    if(encounter){
      setLocalOffset({id:encounter.id,offset:encounter.offset});
      setDisplayExposureStops(encounter.origin.view.exposure);
      setEncounter(null);setAdjustingLens(false);
    }
    if(selectedDeepSkyId){setShowDeepSkyImages(true);setShowExtragalactic(true);setObservationMode('camera');}
    setEnhanceDeepSkyScale(false);
    canvasRef.current?.focus();
  };
  const restoreOptics = (view:SkyView) => {
    setCamera(view.camera);setCentreLocked(view.locked);setAtmospherePreset(view.atmosphere);
    setDisplayExposureStops(view.exposure);setObservationMode(view.mode);setGalaxyColourGrade(view.grade);
    setObserverFollowsDynamics(view.orbit);setPlanetInclinationDegrees(view.inclination);
    setSunAltitudeDegrees(view.sunAltitude);setSunAzimuthDegrees(view.sunAzimuth);
    setIncludeModel(view.model);setShowExtragalactic(view.galaxies);setShowDeepSkyImages(view.images);
    setEnhanceDeepSkyScale(view.enlarge);setShowCoordinateGrid(view.grid);setShowGalacticPlane(view.plane);
    setShowBenchmarkLabels(view.labels);setScintillationEnabled(view.twinkle);
  };
  const restoreSite = (site:Departure) => {
    const {current,epoch,view}=site;
    flight.end();setLocalOffset(view.local);
    setEncounter(null);setAdjustingLens(false);markedFrom.current=null;
    observerDynamicsRef.current=current;
    observerEpochRef.current=epoch;
    setObserverPositionParsec(current.positionParsec);
    setObserverVelocityKilometresPerSecond(current.velocityKilometresPerSecond);
    simulationTimeRef.current=view.year;
    setSimulationTimeYears(view.year);setIsTimePlaying(false);
    const earth=site.earth ? earthObservation(site.earth,view.year) : null;
    setEarthView(earth);
    restoreOptics(view);
    return earth;
  };
  // Navigation is one transition. React will not publish a restored position
  // or exposure until the event ends, so compute the new direction from that
  // same snapshot, including the orbital epoch and Earth's topocentric view.
  const ordinarySky = () => {
    flight.end();
    const view = encounter?.origin.view ?? saveView();
    const earth = encounter ? restoreSite(encounter.origin) : earthView;
    return { view, earth, zenith:earth?.frame.zenith ?? localZenith(view.inclination) };
  };
  const frameStation = (index: number, eye=observerPositionParsec) => {
    const bounds = canvasRef.current?.getBoundingClientRect();
    setCamera(stationCamera(index, eye, bounds?.height ? bounds.width / bounds.height : 1));
  };
  const selectStation = (index: number, start?:ReturnType<typeof ordinarySky>) => {
    cancelSkyPointer();
    const { image } = tourStops[index];
    if (!deepSkyImagesRef.current.has(image.id)) requestPhoto(image);
    manuallyFramed.current = false;
    setTourIndex(index);
    frameStation(index,start?.view.position);
    const url = new URL(start && !start.earth && scope==='galaxy-prediction'
      ? observationLink(window.location.href,language,start.view) : window.location.href);
    url.searchParams.set('tour', tourStops[index].id);
    window.history.replaceState(window.history.state, '', url.href.replaceAll('%2C', ','));
  };
  const startTour = (index: number) => {
    const start=ordinarySky();
    restoreDeparture.current = () => {
      restoreOptics(start.view);setScope(scope);
      setIsTimePlaying(!encounter && isTimePlaying);
    };
    setWelcome(false); setActivePanel(null); setSearchOpen(false);
    setSelectedCompactId(null); setSelectedStarId(null); setSelectedDeepSkyId(null); setNavigationNotice('');
    setIsTimePlaying(false); setCentreLocked(false); setScope('galaxy-prediction');
    setObservationMode('camera'); setAtmospherePreset('space'); setDisplayExposureStops(.5);
    setGalaxyColourGrade('immersive'); setShowDeepSkyImages(true); setEnhanceDeepSkyScale(false);
    setShowExtragalactic(true); setShowCoordinateGrid(false); setShowGalacticPlane(false); setShowBenchmarkLabels(false);
    setTourPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    selectStation(index,start);
    canvasRef.current?.focus();
  };
  const finishTour = (stay: boolean) => {
    if (stay && tourIndex !== null) setSelectedDeepSkyId(tourStops[tourIndex].id);
    else restoreDeparture.current?.();
    restoreDeparture.current = null;
    cancelSkyPointer();
    setTourIndex(null);
    const url = new URL(stay && !earthActive && !closeLens ? currentViewLink() : window.location.href);
    url.searchParams.delete('tour');
    window.history.replaceState(window.history.state, '', url.href.replaceAll('%2C', ','));
    canvasRef.current?.focus();
  };
  const enterObservatory = useEffectEvent(() => {
    setViewReady(true);
    const params = new URL(window.location.href).searchParams;
    const initialView = { ...viewAngles, horizontalFieldOfViewDegrees:restFieldAngle() };
    const view = readObservationLink(params);
    if (view) {
      relocateObserver(view.position);
      setLocalOffset(view.local);
      if (view.year) {
        simulationTimeRef.current=view.year;
        setSimulationTimeYears(view.year);
        if (view.epoch) observerEpochRef.current={
          positionParsec:view.epoch,velocityKilometresPerSecond:circularVelocityAtPosition(view.epoch),
        };
        if (view.velocity) {
          observerDynamicsRef.current={positionParsec:view.position,velocityKilometresPerSecond:view.velocity};
          setObserverVelocityKilometresPerSecond(view.velocity);
        }
      }
      restoreOptics(view);
      const savedTarget=deepSkyTargetsById.get(params.get('atlas')??'');
      if(savedTarget && !params.has('tour') && !params.has('lens')){
        setSelectedDeepSkyId(savedTarget.id);
        if(savedTarget.image && view.images && view.mode==='camera')requestPhoto(savedTarget.image);
      }
      return;
    }
    setCamera(initialView);
    if (tourStops.some(stop => stop.id === params.get('tour')) || compactObjectsById.has(params.get('lens')??'')) return;
    try { setWelcome(shouldShowObservationTutorial(window.localStorage)); } catch { setWelcome(true); }
  });
  // Frame a linked station only after the restored observer and camera have
  // been applied. Leaving the tour then restores the actual departure.
  const enterLinkedTour = useEffectEvent(() => {
    const id = new URL(window.location.href).searchParams.get('tour');
    const index = tourStops.findIndex(stop => stop.id === id);
    if (!touring && index >= 0) { startTour(index); return; }
    const params=new URL(window.location.href).searchParams;
    const object=liveCompactObjects.find(o=>o.id===params.get('lens'));
    if(object) {
      const settings=readLensLink(params,object);
      setBlackHoleSpins(s=>({...s,[object.id]:settings.spin}));
      setBlackHoleAccretionLog(settings.accretion);setLensStyle(settings.style);setBlackHoleSkyExposure(settings.sky);setLensGrid(!!settings.grid);
      const lensObject=settings.year===undefined ? object : compactObjectAtTime(compactObjectsById.get(object.id)!,settings.year);
      if(settings.year!==undefined) {
        simulationTimeRef.current=settings.year;
        setSimulationTimeYears(settings.year);
      }
      enterLens({...lensObject,spin:settings.spin},settings.tilt,true,settings);
    }
  });
  useEffect(() => {
    const params=new URLSearchParams(window.location.search);
    if (!viewReady || (!params.has('tour') && !params.has('lens'))) return;
    const frame = requestAnimationFrame(() => enterLinkedTour());
    return () => cancelAnimationFrame(frame);
  }, [viewReady]);
  const fitTour = useEffectEvent(() => { if (tourIndex !== null && !manuallyFramed.current) frameStation(tourIndex); });
  useEffect(() => {
    const frame = requestAnimationFrame(() => enterObservatory());
    const resize = () => fitTour();
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); };
  }, []);
  useEffect(() => {
    if (!navigationNotice) return;
    const timer = setTimeout(() => setNavigationNotice(''), 6500);
    return () => clearTimeout(timer);
  }, [navigationNotice]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(touring||tutorialStep!==null||event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return;
      const element=event.target as HTMLElement|null;
      if(element?.closest("input,textarea,select,[contenteditable=true]")&&event.key!=="Escape")return;
      if(event.key.toLowerCase()==='c' && !event.repeat && !nearLens && !previewOpen && !searchOpen &&
          scope==='galaxy-prediction' && observationMode==='camera'){
        event.preventDefault();
        setGalaxyColourGrade(current=>current==='immersive'?'observational':'immersive');
      }
      if(event.key==="/"){event.preventDefault();endFlight();cancelSkyPointer();setNavigationNotice("");setSearchOpen(true);setMinimalInterface(false);setActivePanel(null);setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);}
      if(event.key==="Escape"){setMinimalInterface(false);setActivePanel(null);setNavigationNotice("");setSearchOpen(false);setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);canvasRef.current?.focus();}
    };
    window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);
  },[cancelSkyPointer,tutorialStep,touring,nearLens,previewOpen,searchOpen,scope,observationMode,endFlight]);

  const focusDeepSky=(source:DeepSkyTarget,magnify=false)=>{
    const {view,earth,zenith}=ordinarySky();
    const bounds=canvasRef.current?.getBoundingClientRect();
    const target=frameAtlasTarget(source,view.position,view.camera,zenith,view.atmosphere!=='space',
      earth?.altitudeDegrees ?? localSunAltitudeDegrees,bounds?.height ? bounds.width/bounds.height : 1,magnify);
    cancelSkyPointer();setCentreLocked(false);setIsTimePlaying(false);setScope('galaxy-prediction');
    setSelectedCompactId(null);setSelectedStarId(null);setSelectedDeepSkyId(source.id);setSearchOpen(false);setActivePanel(null);
    if(!target){
      setNavigationNotice(en?'You are at this target. Move away to see it.':'目标就在当前位置。请移开一段距离后再观测。');
      return;
    }
    setCamera(target.camera);
    if(target.switchToSpace)setAtmospherePreset('space');
    if(source.image){
      setObservationMode('camera');setShowDeepSkyImages(true);setEnhanceDeepSkyScale(false);
      if(!deepSkyImagesRef.current.has(source.image.id))requestPhoto(source.image);
    }
    if(source.kind==='星系')setShowExtragalactic(true);
    setNavigationNotice(target.switchToSpace
      ? (en?'Switched to space to avoid daylight or the horizon.':'已切换到无大气视图，避开日光或地平线遮挡。')
      : magnify && target.atLimit ? (en?'Maximum zoom reached.':'已到最大倍率。')
      : source.image && (target.switchToSpace || view.atmosphere==='space') && volumeWeight(source.image,view.position)>0
        ? (en?'Nearby view uses illustrative depth.':'近处按观测照片模拟三维结构，景深为示意。')
      : source.image ? (en?'Observation photograph from Earth.':'正在查看地球视角的观测照片。')
      : (en?'Target centred. Faint objects may need more exposure.':'已居中。暗弱天体可能需要提高曝光。'));
  };
  const focusCompact=(object:CompactObject)=>{
    const origin=encounter?.origin ?? (selectedCompactId===object.id ? markedFrom.current : null) ?? departure('black-hole');
    const {view,zenith}=ordinarySky();
    markedFrom.current=origin;
    cancelSkyPointer();setCentreLocked(false);setIsTimePlaying(false);setScope('galaxy-prediction');
    setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(object.id);setSearchOpen(false);setActivePanel(null);
    const {positionParsec:p}=compactObjectAtTime(compactObjectsById.get(object.id)!,view.year);
    const v=view.local?.id===object.id ? {x:-view.local.offset.x,y:-view.local.offset.y,z:-view.local.offset.z} :
      {x:p.x-view.position.x,y:p.y-view.position.y,z:p.z-view.position.z};
    if(Math.hypot(v.x,v.y,v.z)<1e-12){
      setNavigationNotice(en?'At the position of this black hole. Choose a close-up to see it.':'当前位于黑洞坐标。请选择近景视角。');
      return;
    }
    const target=resolveQuickView(v,view.camera,zenith,view.atmosphere!=='space');
    setCamera({...target.camera,horizontalFieldOfViewDegrees:30});
    if(target.switchToSpace)setAtmospherePreset('space');
    setNavigationNotice(en?'Fly closer to resolve the disc, or hold W to move forward.':'可飞近观察吸积盘，也可以按住 W 沿准星前进。');
  };
  const meteredExposure = (object:CompactObject,style=lensStyle,log=blackHoleAccretionLog)=>
    kerrCameraExposure(object.massSolar,object.spin,10**log,style!=='visible');
  const enterLens=(object:CompactObject,tilt:number,fit=false,linked?:LensLink)=>{
    cancelSkyPointer();setCentreLocked(false);setScope('galaxy-prediction');
    setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(object.id);setSearchOpen(false);setActivePanel(null);
    flight.end();
    const origin=encounter?.origin ?? (selectedCompactId===object.id ? markedFrom.current : null) ?? departure('black-hole');
    const rect=canvasRef.current?.getBoundingClientRect();
    const pose=compactCamera(object,tilt,rect?.height ? rect.width/rect.height : 1,
      fit ? undefined : camera.horizontalFieldOfViewDegrees);
    if(!linked && encounter?.id!==object.id && object.id==='m87-star' && lensStyle==='lens')setLensGrid(true);
    setEncounter({id:object.id,tilt,offset:pose.offset,origin});
    relocateObserver(pose.position,true);
    setObserverFollowsDynamics(false);setAtmospherePreset('space');setObservationMode('camera');
    setShowCoordinateGrid(false);setShowGalacticPlane(false);setViewSection('light');
    if(encounter?.id!==object.id)setDisplayExposureStops(linked?.exposure ?? meteredExposure(object,linked?.style,linked?.accretion));
    setCamera(linked?.camera ? discCamera(object,linked.camera,true) : pose.camera);
    setNavigationNotice('');setWelcome(false);
  };
  const reopenLens=()=>{
    if (!closeLens) return;
    setActivePanel(null);setSearchOpen(false);setSelectedStarId(null);setSelectedDeepSkyId(null);
    setSelectedCompactId(closeLens.id);setNavigationNotice('');
  };
  const selectSearchResult=(entry:Pick<SkySearchEntry,'kind'|'id'>, gaia?:PointSourceSample)=>{
    if(entry.kind==="deep-sky"){const target=deepSkyTargetsById.get(entry.id);if(target)focusDeepSky(target);return;}
    if(entry.kind==='compact'){const object=compactObjectsById.get(entry.id);if(object)focusCompact(object);return;}
    setSelectedCompactId(null);
    const source=gaia ?? observedStarsById.get(entry.id);if(!source)return;
    if (gaia) setGaiaTarget(gaia);
    const {view,earth,zenith}=ordinarySky();
    cancelSkyPointer();setCentreLocked(false);setIsTimePlaying(false);setScope("galaxy-prediction");setSelectedStarId(source.id);setSelectedDeepSkyId(null);setSearchOpen(false);setActivePanel(null);
    if(source.id==='sun' && earth){
      setCamera({...resolveQuickView(earth.sunDirection,view.camera,zenith,false).camera,horizontalFieldOfViewDegrees:30});
      setNavigationNotice(earth.altitudeDegrees<0?(en?'The Sun is below the horizon.':'太阳目前在地平线下。'):'');
      return;
    }
    if(source.id==='sun'&&!directionToSun(view.position,view.year)){
      setNavigationNotice(language==='en'?'You are at the Sun’s reference position. Open its details and choose Observe the Sun from Earth.':'当前位于太阳系参考位置。已打开太阳资料，可选择“在地球上看太阳”。');return;
    }
    const position=pointSourcePositionAtTime(source,view.year);
    const direction={x:position.x-view.position.x,y:position.y-view.position.y,z:position.z-view.position.z};
    if(Math.hypot(direction.x,direction.y,direction.z)<1e-12){
      setNavigationNotice(en?'You are at this star. Move away to see it.':'当前位于恒星坐标，请先移开一段距离。');return;
    }
    const target=resolveQuickView(direction,view.camera,zenith,view.atmosphere!=="space");
    setCamera({...target.camera,horizontalFieldOfViewDegrees:Math.min(target.camera.horizontalFieldOfViewDegrees,30)});
    if(target.switchToSpace)setAtmospherePreset("space");
    setNavigationNotice(target.switchToSpace?"目标被地平线遮挡，已暂停时间并切换为无大气视图。":"已暂停时间并居中标记目标；能否看见星光仍取决于距离、大气和感光设置。");
  };

  const updateEarth=(settings:EarthSettings,centre=false)=>{
    setIsTimePlaying(false);
    setCentreLocked(false);
    setNavigationNotice('');
    setEarthTime(settings,centre);
  };
  const rememberDeparture=(kind:'star'|'disc')=>{
    if(!tripOrigin)setTripOrigin(encounter?.origin ?? departure(kind));
    if(encounter)restoreSite(encounter.origin);
  };
  const visitEarth=()=>{
    rememberDeparture('star');
    cancelSkyPointer();
    const settings=encounter?.origin.earth ?? earthSettings ?? todayAtEquatorialNoon();
    setIsTimePlaying(false);setCentreLocked(false);
    setEarthTime(settings,true,encounter?.origin.view.year);
    setScope('galaxy-prediction');setObserverFollowsDynamics(false);setAtmospherePreset('earth-clear');setObservationMode('naked-eye');setDisplayExposureStops(0);
    setSelectedStarId('sun');setSelectedDeepSkyId(null);setSelectedCompactId(null);setActivePanel(null);setSearchOpen(false);
    setNavigationNotice(language==='en'?'On Earth. The initial example is solar noon at the equator and prime meridian. Set a date and coordinates in Sun details.':'已来到地球。首次示例是赤道与本初子午线交点的当地正午；可在太阳资料中修改日期和经纬度。');
  };
  const centreSun=()=>{
    const start=ordinarySky();
    const {earth,view,zenith}=start;
    const direction=earth?.sunDirection??directionToSun(view.position,view.year);
    if(!direction){visitEarth();return;}
    if(earth){setIsTimePlaying(false);setCentreLocked(false);setCamera({...resolveQuickView(direction,view.camera,zenith,false).camera,horizontalFieldOfViewDegrees:30});setNavigationNotice(earth.altitudeDegrees<0?(language==='en'?'The Sun is below the horizon. Change the time or jump to local solar noon.':'太阳目前在地平线下。可更改时间，或跳到当地正午。'):'');}
    else navigateToDirection(direction,language==='en'?'Sun':'太阳',start);
  };
  const visitSun=()=>{
    rememberDeparture('star');
    cancelSkyPointer();
    relocateObserver(solarViewingPosition(encounter?.origin.view.year ?? simulationTimeYears),true);
    setScope('galaxy-prediction');setCentreLocked(false);setObserverFollowsDynamics(false);setAtmospherePreset('space');setObservationMode('camera');setDisplayExposureStops(.5);
    setCamera({azimuthDegrees:0,elevationDegrees:-90,horizontalFieldOfViewDegrees:30});
    setSelectedStarId('sun');setSelectedDeepSkyId(null);setSelectedCompactId(null);setActivePanel(null);setSearchOpen(false);
    setNavigationNotice(language==='en'?'Now 1 parsec from the Sun. Its labelled starlight is at the centre; use Return to departure to go back.':'已移到距太阳 1 秒差距的位置，太阳位于视野中央并显示名称。可通过“返回出发点”回去。');
  };

  const navigateToDirection = (direction: Vector3, label: string, start=ordinarySky()) => {
    const {view,zenith}=start;
    if (Math.hypot(direction.x, direction.y, direction.z) < 1e-9) {
      setNavigationNotice(language==='en'?'The target coincides with your position. Move away to see it.':'目标就在当前位置。移开一段距离后才能看出它的方向。');
      return;
    }
    if(label!=="银河中心")setCentreLocked(false);
    const target = resolveQuickView(direction, view.camera, zenith, view.atmosphere !== "space");
    setCamera(target.camera);
    if (target.switchToSpace) {
      setAtmospherePreset("space");
      setNavigationNotice(`${label}被当前地平线遮挡或紧贴地面，已切换为无大气视图。可在“观测”中恢复行星环境。`);
    } else setNavigationNotice("");
  };
  const lookTowardCentre = () => navigateToDirection({ x: -navigationPosition.x,
    y: -navigationPosition.y, z: -navigationPosition.z }, "银河中心");
  const lookTowardOuterGalaxy = () => navigateToDirection(navigationPosition, "银河外围");
  const viewDiscFrom = (side: 1 | -1) => {
    rememberDeparture('disc');
    const overview = galacticDiscOverview(navigationPosition, side);
    cancelSkyPointer(); setScope('galaxy-prediction'); relocateObserver(overview.position);
    setAtmospherePreset('space'); setCentreLocked(true); setCamera(overview.camera);
    setNavigationNotice(language === 'en' ? 'Moved outside the disc and turned back toward the Milky Way. Time is paused.' : '已离开银河盘面并回望银河，时间已暂停。');
  };

  const returnToDisc=()=>{
    cancelSkyPointer();setScope('galaxy-prediction');
    if(discOrigin){
      restoreSite(discOrigin);
      if(!encounter)setTripOrigin(null);
    } else {
      const position={...observerPositionParsec,z:0};
      relocateObserver(position);
      setCamera(cameraFacingGalacticCentre(position,{...camera,horizontalFieldOfViewDegrees:restFieldAngle()}));
      setAtmospherePreset('space');setCentreLocked(true);
    }
    setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);setActivePanel(null);
    setNavigationNotice(t('已返回出发位置，并恢复原来的视角和曝光。时间已暂停。'));
  };

  const moveObserver = (position: Vector3) => {
    setScope('galaxy-prediction');setNavigationNotice('');
    if(encounter)restoreSite(encounter.origin);
    else if(tripOrigin)restoreOptics(tripOrigin.view);
    setTripOrigin(null);
    relocateObserver(position);
  };
  const aimAtNucleus=()=>{
    cancelSkyPointer();setIsTimePlaying(false);setScope('galaxy-prediction');
    setCentreLocked(true);setAtmospherePreset('space');
    if(observationMode!=='near-infrared')setObservationMode('camera');
    setCamera(current=>({...current,horizontalFieldOfViewDegrees:clamp(current.horizontalFieldOfViewDegrees,18,82)}));
    setNavigationNotice('');
  };
  const visitCluster=()=>{
    rememberDeparture('disc');
    cancelSkyPointer();setScope('galaxy-prediction');
    relocateObserver({x:-20,y:0,z:0});
    setAtmospherePreset('space');setCentreLocked(true);setObservationMode('camera');setDisplayExposureStops(0);
    setCamera({azimuthDegrees:0,elevationDegrees:0,horizontalFieldOfViewDegrees:restFieldAngle()});
    setActivePanel(null);setNavigationNotice('');
  };
  const visitPreset = (preset: typeof observerPresets[number]) => {
    cancelSkyPointer();
    const offPlane = preset.id === "above-disc" || preset.id === "below-disc";
    if (offPlane) {
      rememberDeparture('disc');
      setAtmospherePreset('space');
      setCentreLocked(true);
      setCamera(cameraFacingGalacticCentre(preset.position, {...camera, horizontalFieldOfViewDegrees:100}));
      setScope('galaxy-prediction');
      relocateObserver({...preset.position});
    } else {
      moveObserver({...preset.position});
    }
    const message = offPlane ? '已回望并锁定银河中心。' : discOrigin ? '已恢复出发前的观测设置。'
      : centreLocked ? '继续锁定银河中心。' : '当前朝向保持不变。';
    setNavigationNotice('已跳转至'+preset.name+'，模拟时间已归零。'+message);
  };

  const pan = (dx: number,dy: number) => {
    // A deliberate pan takes over from tracking at the actual live bearing.
    // A tap or a zoom alone keeps tracking.
    flight.steer();
    if (centreLocked) {
      setCamera(camera);
      setCentreLocked(false);
      setNavigationNotice('');
    }
    if (atmospherePreset !== 'space') {
      const frame = earthView?.frame ?? planetaryFrame(planetInclinationDegrees);
      setCamera(current=>turnInLocalFrame(current,frame,dx,dy));
    } else {
      setCamera(current=>current.upDirection?panSpaceCamera(current,dx,dy):
        {...current, azimuthDegrees:normalizeDegrees(current.azimuthDegrees+dx),
          elevationDegrees:clamp(current.elevationDegrees+dy,-89.9,89.9)});
    }
  };
  const en = language === 'en';
  const site = observerPresets.find(({position:p}) => Math.hypot(p.x-observerPositionParsec.x,p.y-observerPositionParsec.y,p.z-observerPositionParsec.z)<.001);
  const atCluster=Math.hypot(observerPositionParsec.x+20,observerPositionParsec.y,observerPositionParsec.z)<.001;
  const drawnModel=drawnModelId?destinations.find(body=>body.id===drawnModelId):undefined;
  const localBody=flight.active && drawnModel;
  const siteName = earthSettings ? (en?'Earth':'地球') : closeLens ? (en?closeLens.nameEn:closeLens.name)
    : localBody ? (en?'Relative position':'相对位置')+' · X / Y / Z'
    : drawnModel ? (en?drawnModel.nameEn:drawnModel.name)
    : atCluster ? (en?'Nuclear cluster':'核星团') : site ? t(site.name) : en?'Free position':'自定义位置';
  const fieldAngle = fieldLabel(camera.horizontalFieldOfViewDegrees);
  const hasDetail = !!(selectedStar || selectedDeepSky || (selectedCompact && !searchOpen && !activePanel));
  const photoId = touring ? tourStops[tourIndex].image.id
    : observationMode==='camera' && showDeepSkyImages ? selectedDeepSky?.image?.id : undefined;
  const waitingForPhoto = !!photoId && photoStatus[photoId] !== 'ready';
  const waitingForStars = !skyPoints || skyPoints.infrared !== (observationMode==='near-infrared') || skyPoints.partial || (!isTimePlaying && (
    Math.hypot(skyPoints.position.x-fieldPosition.x,skyPoints.position.y-fieldPosition.y,
      skyPoints.position.z-fieldPosition.z)>1 || Math.abs(skyPoints.timeYears-simulationTimeYears)>1000));
  const gaiaCount=skyPoints?.gaiaRows?.length ?? 0;
  const catalogueCount=(preparedGalaxyPointSources?.length ?? 0)+gaiaCount;
  const modelCount=skyPoints ? skyPoints.vertices.length / STAR_STRIDE - gaiaCount : 0;
  const stellarLayers = scope==='galaxy-prediction' && <div className="observation-modes source-toggle">
    <span id="stellar-layer">{en?'Stars and galaxies':'恒星与星系'}</span>
    <div role="group" aria-labelledby="stellar-layer">
      <button type="button" aria-pressed={includeModel} onClick={()=>setIncludeModel(true)}>{en?'With model':'星表与模型'}</button>
      <button type="button" aria-pressed={!includeModel} onClick={()=>{setGaiaLayerFailed(false);setIncludeModel(false);}}>{en?'Catalogue only':'仅用星表'}</button>
    </div>
    <p aria-live="polite">{gaiaLayerFailed && (inSurvey || !includeModel)
      ? (en?'Gaia unavailable. Other catalogues remain visible. Tap Catalogue only to retry.':'Gaia 加载失败，其他星表仍可用。再点「仅用星表」重试。')
      : !includeModel ? (!skyPoints?.gaiaRows
        ? (en?'Preparing Gaia positions and velocities…':'正在载入 Gaia 位置与速度…')
        : (en?'The full catalogue is considered at all locations, including distant Gaia stars. The diffuse glow is still modelled.':'此时会从完整星表中筛选天体，远离太阳也会计入 Gaia 样本。银河光带仍由模型计算。'))
      : inSurvey
        ? (en?'Near the Sun, catalogues anchor the sky. Model stars fill in the more distant field. Select a star to check its source.':'太阳附近以实测星表为参照，用模型补充远处星点。点选恒星可查看来源。')
        : (en?'Far from the Sun, nearby stars are simulated. Select a point to check its source. Dust dims the light of more distant stars.':'这里远离太阳，近处的星点来自统计模拟。点选恒星可查看来源。银河中的暗带来自尘埃对远处星光的遮挡。')}</p>
  </div>;
  const snapshot = <SkySnapshot capture={takePhoto} onPreview={setPreviewOpen}
    disabled={flight.moving || softwareStatus==='tracing' || softwareStatus==='failed' || waitingForPhoto ||
      (scope==='galaxy-prediction' && computeState!=='failed' && (waitingForStars || ((!galacticFieldCache || !!nearbyHole) && (!skyComputation || skyComputation.mode!==observationMode || skyComputation.grade!==galaxyColourGrade))))}/>;
  const resetField=()=>{
    if (closeLens && encounter) {enterLens(closeLens,encounter.tilt,true);return;}
    if (selectedDeepSky) {focusDeepSky(selectedDeepSky);return;}
    setCamera(current=>({...current,horizontalFieldOfViewDegrees:restFieldAngle()}));
  };
  const resetLabel=closeLens || selectedDeepSky ? (en?'Fit target':'完整显示目标') : (en?'Reset field of view':'恢复初始视场角');
  const zoomControls=<>
    <button type="button" className="zoom-in" disabled={camera.horizontalFieldOfViewDegrees<=minFieldDegrees} aria-label={en?'Zoom in':'放大'} title={en?'Zoom in':'放大'} onClick={()=>zoom(.7)}><FlightIcon name="plus"/></button>
    <button className={camera.horizontalFieldOfViewDegrees<.1?'zoom-reset precise':'zoom-reset'} type="button" title={resetLabel} aria-label={resetLabel} onClick={resetField}>{fieldAngle}</button>
    <button type="button" className="zoom-out" disabled={camera.horizontalFieldOfViewDegrees>=maxFieldDegrees} aria-label={en?'Zoom out':'缩小'} title={en?'Zoom out':'缩小'} onClick={()=>zoom(1/.7)}><FlightIcon name="minus"/></button>
  </>;
  const selectPanel = (name: Exclude<PanelName,null>) => {
    cancelSkyPointer();
    flight.end();
    if (closeLens && name==='view') {
      if (selectedCompactId===closeLens.id) setSelectedCompactId(null);
      else reopenLens();
      return;
    }
    setSearchOpen(false);setNavigationNotice('');
    setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);
    setActivePanel(current=>current===name?null:name);
  };
  const railButton = (name: Exclude<PanelName,null>, icon: Parameters<typeof FlightIcon>[0]['name'], label:string, title:string) =>
    <button type="button" onClick={()=>selectPanel(name)} aria-label={title} title={title}
      aria-expanded={name==='view' && closeLens ? selectedCompactId===closeLens.id : activePanel===name}
      aria-controls={name==='view' && closeLens ? 'lens-panel' : 'instrument-panel'}>
      <FlightIcon name={icon} size={21}/><span>{label}</span>
    </button>;
  const closePanel = () => {
    if (activePanel) document.querySelector<HTMLButtonElement>('.planetarium-rail button[aria-expanded=true]')?.focus();
    setActivePanel(null);
  };
  const go = (action:()=>void) => {
    action();setActivePanel(null);canvasRef.current?.focus();
  };

  return (
    <main lang={language === "en" ? "en" : "zh-CN"} className={`planetarium-shell${atmospherePreset!=='space' && sunAltitudeDegrees>0 ? ' is-day' : ''}${minimalInterface || touring ? " is-immersed" : ""}${touring ? " is-touring" : ""}`}>
      <div className={encounter?'sky-frame':'sky-frame world-sky'}>
      <canvas ref={skyBackgroundRef} className="sky-background-layer" aria-hidden="true" />
      <canvas ref={compactCanvasRef} className="sky-compact-layer" aria-hidden="true" />
      <canvas ref={compactSoftwareRef} className="sky-compact-layer software-lens" aria-hidden="true" />
      <canvas ref={photoCanvasRef} className="sky-photo-layer" aria-hidden="true" />
      <canvas ref={starCanvasRef} className="sky-stars-layer" aria-hidden="true" />
      <canvas ref={nearCanvasRef} className="sky-stars-layer sky-neighbourhood" aria-hidden="true" />
      <canvas ref={terrainCanvasRef} className="sky-terrain-layer" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className={`planetarium-sky${isSkyDragging ? " is-dragging" : ""}`}
        tabIndex={0}
        aria-label={scope === "galaxy-prediction" ? t("可拖动的银河系内部天球天幕；包含实测亮星与三维银河模型预测") : t("可拖动的数值核验天幕；不是银河预测")}
        onPointerDown={(event) => {
          if(!skyPointerRef.current.begin(event,flight.active))return;
          if(welcome)dismissWelcome();
          if(activePanel==='direction')setActivePanel(null);
          if(event.pointerType==='touch')event.currentTarget.setPointerCapture(event.pointerId);
          completedSkyGestureRef.current=null;
          event.currentTarget.focus();
        }}
        onPointerMove={(event) => {
          const movement=skyPointerRef.current.move(event);
          if(!movement){if(skyPointerRef.current.activePointerId===null)setIsSkyDragging(false);return;}
          if(movement.zoom!==undefined){setIsSkyDragging(true);zoom(movement.zoom);return;}
          if(touring){manuallyFramed.current=true;setTourPaused(true);}
          if(movement.started){
            setIsSkyDragging(true);
            try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* Global release handling remains active. */}
          }
          const pointerScale=camera.horizontalFieldOfViewDegrees/event.currentTarget.clientWidth;
          pan(movement.deltaX*pointerScale, movement.deltaY*pointerScale);
        }}
        onPointerUp={finishSkyPointer}
        onPointerCancel={cancelSkyPointer}
        onLostPointerCapture={event=>{if(skyPointerRef.current.activePointerId===event.pointerId||skyPointerRef.current.secondPointerId===event.pointerId)cancelSkyPointer();}}
        onClick={(event) => {
          const gesture=completedSkyGestureRef.current;
          completedSkyGestureRef.current=null;
          if(!gesture||gesture.dragged||touring||scope!=="galaxy-prediction")return;
          if(flight.active && flight.moving){flight.stop();return;}
          if(minimalInterface)return;
          // Picking is independent of the press lifecycle, so even a failed
          // catalogue lookup cannot leave the camera attached to the mouse.
          try{
            const rect=event.currentTarget.getBoundingClientRect();
            if(atmospherePreset!=="space"&&isSkyPointObscured(camera,rect.width,rect.height,gesture.x-rect.left,gesture.y-rect.top,planetInclinationDegrees,planetPanoramaRasterRef.current,earthView?.frame)){
              setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);setNavigationNotice("这里是被地表遮挡的方向。可以通过搜索定位天体。");return;
            }
            if(earthView){
              const projected=projectDirectionPerspective(earthView.sunDirection,camera,rect.width,rect.height);
              const radius=rect.width/(2*Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360))*Math.tan(earthView.angularRadiusDegrees*Math.PI/180);
              if(projected.visible&&Math.hypot(projected.canvasX-(gesture.x-rect.left),projected.canvasY-(gesture.y-rect.top))<=Math.max(radius,gesture.pointerType==='touch'?22:12)){
                setSelectedStarId('sun');setSelectedDeepSkyId(null);setSelectedCompactId(null);setActivePanel(null);setSearchOpen(false);setNavigationNotice('');return;
              }
            }
            const displayedPosition=displayPosition;
            if(nearCanvasRef.current?.style.visibility==='visible'){
              const disc=resolvedStar(destinations,displayedPosition,camera,event.currentTarget.width,event.currentTarget.height);
              if(disc&&stellarHit(disc,camera,(gesture.x-rect.left)/rect.width,(gesture.y-rect.top)/rect.height,rect.width/rect.height)){
                flight.end();setSelectedStarId(disc.id);setSelectedDeepSkyId(null);setSelectedCompactId(null);
                setSearchOpen(false);setActivePanel(null);setNavigationNotice('');return;
              }
            }
            const displayedLens=liveCompactObjects.map(object=>lensView(object,displayedPosition,preciseEye?.id===object.id?preciseEye.offset:undefined)).filter(view=>view!==null).sort((a,b)=>b.strength-a.strength)[0]??null;
            if(displayedLens)displayedLens.discEdgeFade=blackHoleArtistic&&atmospherePreset==='space';
            const resolved=atmospherePreset==='space'&&compactRendererRef.current?nearestResolvedCompact(liveCompactObjects,displayedPosition,camera,event.currentTarget.width,event.currentTarget.height,preciseEye):undefined;
            if(displayedLens)displayedLens.resolved=!!resolved;
            const lensX=(gesture.x-rect.left)/rect.width,lensY=(gesture.y-rect.top)/rect.height;
            const ray=resolved?compactRendererRef.current?.sourceDirectionAtPixel(lensX,lensY):null;
            if (resolved && !ray && closeLens) { reopenLens(); return; }
            if (resolved && !ray && displayedLens) {
              const centre=projectDirectionPerspective(displayedLens.direction,camera,rect.width,rect.height);
              const focal=rect.width/(2*Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360));
              if(Math.hypot(centre.canvasX-lensX*rect.width,centre.canvasY-lensY*rect.height)<
                 Math.max(12,20.5*focal*displayedLens.strength/centre.forwardCosine)){
                flight.end();markedFrom.current=null;setSelectedCompactId(resolved.id);setSelectedStarId(null);setSelectedDeepSkyId(null);
                setActivePanel(null);setSearchOpen(false);setNavigationNotice('');return;
              }
            }
            const pickCamera=ray?{azimuthDegrees:Math.atan2(ray.y,ray.x)*180/Math.PI,elevationDegrees:Math.asin(clamp(ray.z,-1,1))*180/Math.PI,horizontalFieldOfViewDegrees:2}:camera;
            const hit=closeLens&&resolved&&!ray?null:pickObservedStar(preparedGalaxyPointSources??[],pickCamera,displayedPosition,simulationTimeYears,
              rect.width,rect.height,ray?rect.width/2:gesture.x-rect.left,ray?rect.height/2:gesture.y-rect.top,ray?rect.width*.06:gesture.pointerType==="touch"?22:12,
              atmosphereZenith,atmospherePreset,observationMode,sunAltitudeDegrees,ray?null:displayedLens,skyPoints,
              includeModel&&!ray?(gesture.pointerType==="touch"?9:4):0);
            const hitGaia=hit?.id.startsWith('gaia-dr3-bright-') ? fullGaia?.row(Number(hit.id.slice('gaia-dr3-bright-'.length))) : undefined;
            const ratioX=event.currentTarget.width/rect.width,ratioY=event.currentTarget.height/rect.height;
            const px=(gesture.x-rect.left)*ratioX,py=(gesture.y-rect.top)*ratioY;
            const photoHit=ray?null:pickDeepSkyTarget(deepSkyHitAreasRef.current,px,py,(gesture.pointerType==="touch"?12:7)*ratioX);
            const volume=activeVolumeRef.current;
            const deepHit=photoHit??(!ray&&volume&&(photoCanvasRef.current?.getContext('2d')?.getImageData(px,py,1,1).data[3]??0)>12?{id:volume}:null);
            const tightStar=hit?.role==="observed-bright-star"&&Math.hypot(hit.canvasX-(gesture.x-rect.left),hit.canvasY-(gesture.y-rect.top))<=(gesture.pointerType==="touch"?8:4);
            if (resolved && closeLens && !hit) { reopenLens(); return; }
            if(deepHit||hit)flight.end();
            if(deepHit&&!tightStar){setSelectedCompactId(null);setSelectedDeepSkyId(deepHit.id);setSelectedStarId(null);setSearchOpen(false);setActivePanel(null);setNavigationNotice("");}
            else if(hit&&(hitGaia||observedStarsById.has(hit.id))){if(hitGaia)setGaiaTarget(hitGaia);setSelectedCompactId(null);setSelectedStarId(hit.id);setSelectedDeepSkyId(null);setSearchOpen(false);setActivePanel(null);setNavigationNotice("");}
            else if(hit?.role==='model-population-tracer'){
              setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);setActivePanel(null);
              const distance=hit.distanceParsec.toLocaleString(locale,{maximumFractionDigits:1});
              const magnitude=hit.apparentVisualMagnitude.toFixed(1);
              const band=skyPoints?.infrared ? (en?'IR equivalent':'近红外等效星等') : (en?'Apparent':'视星等');
              setNavigationNotice(en
                ? `Simulated star · ~${distance} pc · ${band} ${magnitude} mag · No catalogue ID`
                : `模拟星点 · 约 ${distance} pc · ${band} ${magnitude} 等 · 无实测编号`);
            }
            else{setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);setNavigationNotice("没有选中已载入的天体。可以点击星云、星团，也可以搜索名称或星表编号。");}
          }catch(error){console.error("Object selection failed",error);setNavigationNotice("这次未能读取天体资料，请重新点选。视角已停止拖动。");}
        }}
        onKeyDown={(event) => {
          if(event.ctrlKey||event.metaKey||event.altKey)return;
          if (event.key === '+' || event.key === '=' || event.key === '-') {
            event.preventDefault();zoom(event.key === '-' ? 1.25 : .8);return;
          }
          if (touring) return;
          const step = Math.min(3, camera.horizontalFieldOfViewDegrees / 24);
          const azimuthStep = event.key === "ArrowLeft" ? step : event.key === "ArrowRight" ? -step : 0;
          const elevationStep = event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0;
          if (azimuthStep === 0 && elevationStep === 0) return;
          event.preventDefault();
          pan(azimuthStep,elevationStep);
        }}
      />

      {(flight.active || !photoId && !nearLens || isSkyDragging || showCoordinateGrid) &&
        <div className="view-reticle" aria-hidden="true"><span /><span /></div>}
      </div>
      {touring && <SkyTour index={tourIndex} paused={tourPaused || previewOpen}
        ready={photoStatus[tourStops[tourIndex].image.id] === 'ready'}
        failed={photoStatus[tourStops[tourIndex].image.id] === 'failed'}
        onPause={setTourPaused} onSelect={selectStation} onExit={finishTour}/>}
      {welcome && !minimalInterface && !touring && !activePanel && !searchOpen && !selectedStar && !selectedCompact && !selectedDeepSky && <div className="welcome-hint">
        <FlightIcon name="drag" size={16}/><span>{en ? 'Drag to steer · Pinch to zoom · F to fly' : '拖动转向，双指或滚轮缩放，点「飞行」移动'}</span>
        <button type="button" onClick={startTutorial}>{language === 'en' ? 'Take the tutorial' : '查看教程'}</button>
        <button type="button" aria-label={language === 'en' ? 'Dismiss hint' : '关闭提示'} onClick={dismissWelcome}><FlightIcon name="close" size={15}/></button>
      </div>}
      {tutorialStep!==null&&<ObservationTutorial step={tutorialStep} onStep={changeTutorialStep} onClose={finishTutorial}/>}
      <SkyCollection photo={snapshot} zoom={zoomControls}>
      {searchOpen&&<SkySearch index={searchIndex} gaia={gaiaMagnitudes} gaiaRecord={fullGaia?.row} loading={catalogueState==="loading"||gaiaCatalogueState==="loading"} failed={catalogueState==="failed"||gaiaCatalogueState==="failed"} onSelect={selectSearchResult} onClose={closeSearch}/>}
      {selectedCompact&&!searchOpen&&!activePanel&&<CompactObjectDetail
        flight={closeLens?<button type="button" className="begin-flight" onClick={()=>flight.begin(closeLens.id)}>
          <FlightIcon name="flight" size={16}/>{en?'Fly from here':'从这里自由飞行'}</button>
          :<FlyTo id={selectedCompact.id} fly={flight.fly}/>}
        key={selectedCompact.id+(encounter?'-close':'-sky')}
        software={!!softwareStatus} grid={lensGrid} onGrid={()=>setLensGrid(v=>!v)}
        object={selectedCompact} observer={observerPositionParsec} offset={preciseEye?.id===selectedCompact.id?preciseEye.offset:undefined}
        onClose={()=>setSelectedCompactId(null)}
        onCentre={()=>focusCompact(selectedCompact)} onExit={returnToDisc} onPreview={setAdjustingLens} link={currentViewLink}
        tilt={encounter?.tilt} onVisit={(tilt,fit)=>enterLens(selectedCompact,tilt,fit)}
        onZoom={()=>{setCentreLocked(false);setCamera(compactCamera(selectedCompact,encounter?.tilt??0,1,5.2).camera);}}
        flowing={discFlowing} flowSpeed={discFlowSpeed} onFlowChange={setMotionOverride} onFlowSpeedChange={setDiscFlowSpeed}
        onSpinChange={value=>{
          setBlackHoleSpins(current=>({...current,[selectedCompact.id]:value}));
          const delta= meteredExposure({...selectedCompact,spin:value}) - meteredExposure(selectedCompact);
          setDisplayExposureStops(v=>clamp(v+delta,-40,20));
        }}
        exposure={displayExposureStops} onExposureChange={setDisplayExposureStops}
        onAuto={()=>setDisplayExposureStops(meteredExposure(selectedCompact))}
        accretionLog={blackHoleAccretionLog} onAccretionChange={setBlackHoleAccretionLog}
        style={lensStyle} skyExposure={blackHoleSkyExposure} onSkyExposureChange={setBlackHoleSkyExposure}
        onStyleChange={style=>{
          if(style!==lensStyle && style!=='lens')setDisplayExposureStops(meteredExposure(selectedCompact,style));
          if(style==='lens' && selectedCompact.id==='m87-star' && lensStyle!=='lens')setLensGrid(true);
          setLensStyle(style);
        }}/>}
      {selectedDeepSky&&<DeepSkyDetail target={selectedDeepSky} observer={observerPositionParsec}
        flight={selectedDeepSky.image && !selectedDeepSky.image.redshift ? <FlyTo id={selectedDeepSky.id} fly={flight.fly}/>:undefined}
        link={earthActive ? undefined : currentViewLink}
        photoState={waitingForPhoto && photoId ? (photoStatus[photoId] === 'failed' ? 'failed' : 'loading') : undefined}
        onRetry={()=>{if(selectedDeepSky.image) requestPhoto(selectedDeepSky.image);}}
        onClose={()=>setSelectedDeepSkyId(null)} onCentre={()=>focusDeepSky(selectedDeepSky,true)}/>}
      {selectedStar?.id==='sun'&&<SunDetail flight={directionToSun(observerPositionParsec,simulationTimeYears)?<FlyTo id="sun" fly={flight.fly}/>:undefined} observer={observerPositionParsec} timeYears={simulationTimeYears} onClose={()=>setSelectedStarId(null)} onVisit={visitSun} onEarth={visitEarth} earthSettings={earthSettings} earthView={earthView} onEarthChange={updateEarth} onReturn={discOrigin?returnToDisc:undefined}
        onCentre={centreSun}/>}
      {selectedStar && selectedStar.id!=='sun' && <StarDetail source={selectedStar} observer={observerPositionParsec} mode={observationMode} timeYears={simulationTimeYears}
        flight={stellarSurfaces.some(star=>star.id===selectedStar.id)?<FlyTo id={selectedStar.id} fly={flight.fly}/>:undefined}
        onClose={() => setSelectedStarId(null)} onCentre={() => {
          const position = pointSourcePositionAtTime(selectedStar, encounter?.origin.view.year ?? simulationTimeYears);
          navigateToDirection({x:position.x-navigationPosition.x,y:position.y-navigationPosition.y,z:position.z-navigationPosition.z}, starName(selectedStar.displayName,language,selectedStar.id));
        }} />}

      </SkyCollection>
      <div className="observatory-header-actions">
        <ObservationMusic position={observerPositionParsec} ready={viewReady} />
        <button className="observatory-language" type="button" onClick={() => { cancelSkyPointer(); toggleLanguage(); }}
          title={en?'切换为中文':'Switch to English'} aria-label={en?'切换为中文':'Switch to English'}>{en?'中文':'EN'}</button>
        {minimalInterface && <FullscreenButton/>}
        {!touring && <button className="immersion-toggle" type="button" aria-pressed={minimalInterface}
          aria-label={minimalInterface ? t("显示控制") : t("沉浸观察")} title={minimalInterface ? t("显示控制") : t("沉浸观察")}
          onClick={() => { cancelSkyPointer();setMinimalInterface(!minimalInterface);setActivePanel(null);
            setSearchOpen(false);setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);setNavigationNotice(''); }}>
          <FlightIcon name={minimalInterface ? "collapse" : "expand"} size={19}/>
          {minimalInterface && <span>{t("显示控制")}</span>}
        </button>}
        {!touring && <button type="button" className="tour-trigger" aria-label={en?'Deep sky tour':'深空巡游'} title={en?'Deep sky tour':'深空巡游'} onClick={()=>startTour(0)}>
          <FlightIcon name="compass" size={18}/><span>{en?'Deep sky tour':'深空巡游'}</span>
        </button>}
      </div>
      <div className="compute-status" role="status">{t(renderError) || (softwareStatus==='failed' ? <>
        {en?'Ray tracing unavailable. ':'光路计算失败。'} <button type="button" onClick={retrySoftwareLens}>{en?'Retry':'重试'}</button></>
        : softwareStatus==='tracing' ? (en?'Tracing rays…':'正在计算光路…') : computeState === "failed" ? t("背景计算暂不可用，请刷新重试") : computeState === "updating" && !flight.moving && !touring && !searchOpen && !activePanel ? (galacticFieldCache ? (isPositionScrubbing || isTimePlaying ? "" : t("正在补充星空细节…")) : t("正在更新星光与尘埃…")) : "")}</div>
      {navigationNotice && !waitingForPhoto && !searchOpen && !activePanel && <div className="navigation-notice" role="status">{t(navigationNotice)}<button onClick={() => setNavigationNotice("")} type="button" aria-label={t("关闭视角提示")}><FlightIcon name="close" size={18}/></button></div>}
      <header className="planetarium-topbar">
        <Link href={en?'/en':'/'} className="planetarium-brand" aria-label={t("返回银河夜航首页")} title={t("返回银河夜航首页")}>
          <img className="observing-brand-logo" src="/brand/logo-starboat.webp" alt="" width="46" height="46"/>
          <span><strong>{t('银河夜航')}</strong><small>{en?'OBSERVATORY':'GALACTIC NIGHTFLIGHT'}</small></span>
        </Link>
        <AzimuthScale azimuth={heading} compass={!!horizon}/>
        <div className="catalogue-status">
        <div className={scope === "galaxy-prediction" ? "scene-claim prediction" : "scene-claim benchmark"}>
          <i aria-hidden="true" />
          <span>{scope === "galaxy-prediction" ? catalogueState === "ready" && gaiaCatalogueState === "ready" ? (language==='en'?`Searchable catalogue: ${observedCatalogueCount.toLocaleString(locale)} stars · real anchors + 3D populations`:`可查询 ${observedCatalogueCount.toLocaleString(locale)} 颗恒星 · 实测标志星 + 三维恒星族群`) : catalogueState === "loading" || gaiaCatalogueState === "loading" ? t("银河预测天幕：观测星表载入中 + 三维恒星与尘埃模型") : t(`银河预测天幕：${observedCatalogueCount.toLocaleString(locale)} 颗已载入观测恒星 + 三维模型`) : t(`数值核验天幕：${numericalBenchmarkEmitters.length.toLocaleString(locale)} 个确定性三维测试光源`)}</span>
        </div>
        </div>
      </header>

      <nav className="planetarium-rail" aria-label={t('观察快捷控制')}>
        <button data-guide="search" ref={searchButtonRef} type="button" className={searchOpen?"is-active search-trigger":"search-trigger"} aria-expanded={searchOpen} aria-keyshortcuts="/" aria-label={t("搜索天体")} title={t("搜索天体")+"  /"} onClick={()=>{flight.end();cancelSkyPointer();setNavigationNotice("");setSearchOpen(value=>!value);setActivePanel(null);setSelectedStarId(null);setSelectedDeepSkyId(null);setSelectedCompactId(null);}}><FlightIcon name="search" size={21}/><span>{en ? "Search" : "搜索"}</span></button>
        <i aria-hidden="true"/>
        {railButton('direction','target',en?'View':'朝向',t('看向方向'))}
        {railButton('location','pin',en?'Position':'位置',t('位置跳转'))}
        {railButton('view','sliders',en?'Optics':'观测',t('观察设置'))}
        {railButton('cosmos','orbit',en?'Atlas':'图鉴',en?'Deep-sky atlas':'深空图鉴')}
        {railButton('physics','chart',en?'Data':'数据',t('物理验证'))}
      </nav>
      {!hasDetail && <div className="zoom-controls">
        {snapshot}
        {!flight.active && <button type="button" className="flight-trigger" onClick={()=>flight.begin()} aria-keyshortcuts="f"
          aria-label={en?'Free flight':'自由飞行'} title={en?'Free flight · F':'自由飞行 · F'}>
          <FlightIcon name="flight" size={19}/><span>{en?'Fly':'飞行'}</span>
        </button>}
        {zoomControls}
      </div>}


      {flight.active ? <FlightControls pilot={flight} onReturn={returnToDisc} canReturn={!!tripOrigin}/> :
      <SkyClock playing={isTimePlaying} backwards={timeDirection<0}
        onPlay={()=>{setLocalOffset(undefined);setNavigationNotice('');setIsTimePlaying(value=>!value);}}
        onReverse={()=>setTimeDirection(value=>value===1?-1:1)} onReset={resetSimulationTime}
        time={t(formatTimeYears(simulationTimeYears,locale))} power={timeSpeedPower} onSpeed={setTimeSpeedPower}
        follows={observerFollowsDynamics} onFollow={setObserverFollowsDynamics}
        earth={earthSettings ? {utcMillis:earthSettings.utcMillis, speed:earthSpeed, onSpeed:setEarthSpeed,
          follow:followEarth, onFollow:setFollowEarth, local:!centreLocked && atmospherePreset!=='space',
          onDetails:()=>{setSelectedStarId('sun');setSelectedCompactId(null);setSelectedDeepSkyId(null);setActivePanel(null);}
        } : undefined}/>}

      <aside key={activePanel} id="instrument-panel" className={activePanel?'planetarium-panel is-open':'planetarium-panel'} hidden={!activePanel}
        aria-label={t('观察快捷控制')}>
        <div className="panel-body direction-panel" hidden={activePanel!=='direction'}>
          <div className="panel-heading">
            <div><span>{en?'Navigation':'视线导航'}</span><h2>{t('看向方向')}</h2></div>
            <button type="button" onClick={closePanel} aria-label={en?'Close directions':'关闭朝向'}><FlightIcon name="close"/></button>
          </div>
          {encounter && <p className="map-hint location-origin">{en?'Choose a direction to leave the close-up and look from your departure site.':'选择银河方向后会退出近景，从出发位置看向该方向。'}</p>}
          <div className="direction-buttons" data-guide="directions">
            <button type="button" onClick={()=>go(lookTowardCentre)}><FlightIcon name="target"/>{t("银河中心")}</button>
            <button type="button" onClick={()=>go(lookTowardOuterGalaxy)}><FlightIcon name="orbit"/>{t("银河外围")}</button>
            <button type="button" onClick={()=>go(()=>navigateToDirection({x:0,y:0,z:1},en?'North galactic pole':'北银极'))}>
              <FlightIcon name="up"/>{en?'North galactic pole':'北银极'}
            </button>
            <button type="button" onClick={()=>go(()=>navigateToDirection({x:0,y:0,z:-1},en?'South galactic pole':'南银极'))}>
              <FlightIcon name="down"/>{en?'South galactic pole':'南银极'}
            </button>
          </div>
          <button data-guide="centre-lock" type="button" role="switch" aria-checked={centreLocked} className="centre-lock" onClick={toggleCentreLock}>
            {centreLocked?t('中心已锁定'):t('锁定中心')}<i aria-hidden="true"/>
          </button>
          <h3>{en?'Move the observer':'移动观察位置'}</h3>
          <button className="begin-flight" type="button" onClick={()=>flight.begin()}><FlightIcon name="flight" size={16}/>{en?'Fly along sight':'沿准星自由飞行'}<kbd>W / S</kbd></button>
          <div className="direction-buttons">
            <button type="button" onClick={()=>go(()=>viewDiscFrom(1))}><FlightIcon name="up"/>{en?'Above the disc':'盘面上方'}</button>
            <button type="button" onClick={()=>go(()=>viewDiscFrom(-1))}><FlightIcon name="down"/>{en?'Below the disc':'盘面下方'}</button>
            <button type="button" onClick={()=>go(visitEarth)}><FlightIcon name="globe"/>{en?'Earth':'地球观测'}</button>
            <button type="button" disabled={!discOrigin&&Math.abs(observerPositionParsec.z)<1} onClick={()=>go(returnToDisc)}>
              <FlightIcon name="reset"/>{discOrigin&&(discOrigin.kind!=='disc'||Math.abs(discOrigin.view.position.z)>=1000)?(en?'Return':'返回出发点'):(en?'Return to disc':'返回盘面')}
            </button>
          </div>
          <h3>{en?'Guides':'方向辅助'}</h3>
          <div className="direction-buttons">
            <button type="button" onClick={()=>setShowCoordinateGrid(value=>!value)} aria-pressed={showCoordinateGrid}><FlightIcon name="grid"/>{t('网格')}</button>
            <button type="button" onClick={()=>setShowGalacticPlane(value=>!value)} aria-pressed={showGalacticPlane}><FlightIcon name="level"/>{t('银河盘面')}</button>
          </div>
        </div>

        {activePanel === "view" && (
          <div className="panel-body settings-panel">
            <div className="panel-heading"><div><span>{t("观察设置")}</span><h2>{t("天幕与视线")}</h2></div><button type="button" onClick={closePanel} aria-label={t("关闭观察设置")}><FlightIcon name="close" size={18}/></button></div>
            <div className="instrument-tabs" role="group" aria-label={en?'Settings sections':'观测选项'}>
              {([['light',en?'Camera':'感光'],['air',en?'Atmosphere':'环境'],['layers',en?'Layers':'图层']] as const).map(([id,title])=>
                <button key={id} type="button" aria-pressed={viewSection===id} onClick={()=>setViewSection(id)}>{title}</button>)}
            </div>
            {viewSection==='light' && <>
            <div className="observation-modes"><span>{t("感光响应")}</span><div data-guide="response"><button className={observationMode === "naked-eye" ? "is-active" : ""} onClick={() => setObservationMode("naked-eye")} type="button">{t("裸眼")}</button><button className={observationMode === "dark-adapted" ? "is-active" : ""} onClick={() => setObservationMode("dark-adapted")} type="button">{t("暗适应")}</button><button className={observationMode === "camera" ? "is-active" : ""} onClick={() => setObservationMode("camera")} type="button">{t("相机")}</button><button className={observationMode === "near-infrared" ? "is-active" : ""} onClick={() => setObservationMode("near-infrared")} type="button">{t("近红外")}</button></div><p>{t(observationModeDescription(observationMode))}</p></div>
            {observationMode==='camera' && <div className="observation-modes tone-profile">
              <span>{t("显示色彩")}<kbd title={en?'Press C to compare colour profiles':'按 C 对照两种显示色彩'}>C</kbd></span>
              <div>{(['observational','immersive'] as const).map(profile=>
                <button key={profile} aria-pressed={galaxyColourGrade===profile} type="button" onClick={()=>setGalaxyColourGrade(profile)}>
                  {profile==='immersive'?t("沉浸增强"):t("观测映射")}
                </button>)}
              </div>
              <p>{galaxyColourGrade==='immersive'
                ? en?'Deepens shadows and brings out warm and cool stars. Dust transmission stays the same.':'压低暗部，突出恒星的冷暖和银带层次。尘埃透光率保持不变。'
                : en?'Restrained star colours with more detail in the shadows.':'星色更克制，暗处的微弱星光更容易分辨。'}</p>
            </div>}
            <label className="planetarium-range"><span><b>{t("显示曝光")}</b><output>{displayExposureStops > 0 ? "+" : ""}{displayExposureStops.toFixed(1)}{t(" 级")}</output></span>
              <InstrumentRange min={closeLens?-40:-2} max={closeLens?20:3} step="0.1" value={displayExposureStops} onChange={event => setDisplayExposureStops(Number(event.target.value))} />
              <small>{en?'Each stop doubles the linear light signal.':'曝光每增加一级，显示前的线性光信号加倍。'}
                {(observationMode === 'camera' || observationMode === 'near-infrared') && !nearLens &&
                  (en ? ' The camera holds the same exposure as you move.' : '移动时，相机保持相同的曝光。')}</small>
            </label>
            <label className="planetarium-range">
              <span><b>{t("水平视场角")}</b><output>{fieldAngle}</output></span>
              <InstrumentRange min={0} max={1000} step={1} aria-valuetext={fieldAngle}
                value={Math.round(1000*Math.log(camera.horizontalFieldOfViewDegrees/minFieldDegrees)/Math.log(maxFieldDegrees/minFieldDegrees))}
                onChange={event=>{
                  manuallyFramed.current=true;
                  const t=Number(event.target.value)/1000;
                  const angle=minFieldDegrees*(maxFieldDegrees/minFieldDegrees)**t;
                  setCamera(current=>({...current,horizontalFieldOfViewDegrees:angle}));
                }}/>
              <small>{t("视场角越小，画面放得越大。")}</small>
            </label>
            <label className="planetarium-range">
              <span><b>{horizon ? altitudeLabel : t("盘面仰角")}</b><output>{altitude.toFixed(1)}°</output></span>
              <InstrumentRange disabled={centreLocked} min="-89.9" max="89.9" step="0.1" value={altitude} onChange={event => {
                const value = Number(event.target.value);
                if (horizon) pan(0, value-altitude);
                else setCamera(current => ({...current, elevationDegrees:value}));
              }} />
              <small>{centreLocked?t("关闭中心锁定后可调整。"):""}{horizon ? (en?"Local horizon is 0°.":"当地地平线为 0°，正值朝上。") : t("正值看向银河盘上方，负值看向下方。")}</small>
            </label>
            <button type="button" className="reset-optics" onClick={()=>{
              setDisplayExposureStops(0);setCamera(current=>({...current,horizontalFieldOfViewDegrees:restFieldAngle()}));
            }}><FlightIcon name="reset" size={15}/>{en?'Reset exposure and field of view':'重置曝光与视场角'}</button>
            </>}
            {viewSection==='air' && <>
            <div className="atmosphere-controls">
              <span>{t("行星大气")}</span>
              <div className="atmosphere-cards">
                <button type="button" className={atmospherePreset === "space" ? "is-active" : ""} onClick={() => setAtmospherePreset("space")}><strong>{t("无大气")}</strong><small>{t("轨道或深空视点")}</small></button>
                <button type="button" className={atmospherePreset === "earth-clear" ? "is-active" : ""} onClick={() => setAtmospherePreset("earth-clear")}><strong>{t("晴朗")}</strong><small>{t("较低消光与地平辉光")}</small></button>
                <button type="button" className={atmospherePreset === "earth-hazy" ? "is-active" : ""} onClick={() => setAtmospherePreset("earth-hazy")}><strong>{t("轻雾")}</strong><small>{t("较强散射与近地平衰减")}</small></button>
              </div>
              {atmospherePreset !== "space" && <>
                <label className="scintillation-control"><input type="checkbox" checked={scintillationEnabled} onChange={event=>setScintillationEnabled(event.target.checked)}/><span>{language==='en'?'Atmospheric star twinkling':'大气中的星光闪烁'}</span></label>
                <p className="control-definition">{reducedMotion ? (language==='en'?'Twinkling is paused to follow your reduced-motion preference.':'已遵循系统的减少动态效果设置，暂停闪烁。') : (language==='en'?'Stars shimmer independently, more noticeably near the horizon. Twinkling continues while galactic time is paused.':'星光各自轻微明暗起伏，靠近地平线时更明显。暂停银河时间后，闪烁仍会继续。')}</p>
                {earthSettings?<p className="control-definition">{language==='en'?'Earth’s horizon and daylight follow the date and coordinates in Sun details.':'地球地平线和昼夜由日期、时间与经纬度共同决定，可在“地球位置与时间”中调整。'}</p>:<><label className="planetarium-range"><span><b>{t("行星地平倾角")}</b><output>{planetInclinationDegrees}°</output></span>
                  <InstrumentRange min="-75" max="75" step="1" value={planetInclinationDegrees} onChange={event => setPlanetInclinationDegrees(Number(event.target.value))} />
                  <small>{t("改变模拟行星的地平线倾角，镜头方向保持不变。")}</small>
                </label>
                <div className="observation-modes twilight-presets"><span>{t("当地晨昏")}</span><div><button type="button" className={sunAltitudeDegrees === -18 ? "is-active" : ""} onClick={() => setSunAltitudeDegrees(-18)}>{t("深夜")}</button><button type="button" className={sunAltitudeDegrees === -12 ? "is-active" : ""} onClick={() => setSunAltitudeDegrees(-12)}>{t("天文暮光")}</button><button type="button" className={sunAltitudeDegrees === -6 ? "is-active" : ""} onClick={() => setSunAltitudeDegrees(-6)}>{t("民用暮光")}</button><button type="button" className={sunAltitudeDegrees === 0 ? "is-active" : ""} onClick={() => setSunAltitudeDegrees(0)}>{t("日出日落")}</button><button type="button" className={sunAltitudeDegrees === 30 ? "is-active" : ""} onClick={() => setSunAltitudeDegrees(30)}>{t("白昼")}</button></div></div>
                <label className="planetarium-range twilight-range"><span><b>{t("当地恒星高度")}</b><output>{sunAltitudeDegrees > 0 ? "+" : ""}{sunAltitudeDegrees.toFixed(0)}°</output></span><InstrumentRange min="-24" max="60" step="1" value={sunAltitudeDegrees} onChange={(event) => setSunAltitudeDegrees(Number(event.target.value))} /><small>{t("当地恒星高度表示照亮行星大气的恒星相对地平线的角度；负值在地平线下，正值在地平线上。它通过大气散射决定深夜、暮光和白昼。")}</small></label>
                <label className="planetarium-range twilight-range"><span><b>{t("当地恒星方位")}</b><output>{sunAzimuthDegrees.toFixed(0)}°</output></span><InstrumentRange min="0" max="360" step="1" value={sunAzimuthDegrees} onChange={(event) => setSunAzimuthDegrees(Number(event.target.value))} /><small>{t("当地恒星方位表示光源沿地平线一周的方向，单位为度；它决定暮光与日光在天空哪一侧最亮。")}</small></label></>}
              </>}
            </div>
            <p className="control-definition">{t("行星模式下，镜头保持当地竖直方向，银河带随行星地平朝向呈现相应倾斜；进入无大气模式后，以银河盘上方作为画面向上方向。")}</p>
            </>}
            {viewSection==='layers' && <>
            {stellarLayers}
            <div className="overlay-switches">
              <label><input type="checkbox" checked={showCoordinateGrid} onChange={(event) => setShowCoordinateGrid(event.target.checked)} /><span>{t("银河坐标网格")}</span></label>
              <label><input type="checkbox" checked={showGalacticPlane} onChange={(event) => setShowGalacticPlane(event.target.checked)} /><span>{t("银河盘面基准线")}</span></label>
              <label><input type="checkbox" checked={showBenchmarkLabels} onChange={(event) => setShowBenchmarkLabels(event.target.checked)} /><span>{scope === "galaxy-prediction" ? t("亮星名称") : t("方向核验源标签")}</span></label>
              <label><input type="checkbox" checked={showExtragalactic} onChange={(event) => setShowExtragalactic(event.target.checked)} /><span>{t("银河系外星系")}</span></label>
              <label><input type="checkbox" checked={showDeepSkyImages} onChange={(event) => setShowDeepSkyImages(event.target.checked)} /><span>{t("深空观测影像")}</span></label>
              <label><input type="checkbox" checked={enhanceDeepSkyScale} onChange={(event) => setEnhanceDeepSkyScale(event.target.checked)} /><span>{t("影像辨认尺度增强")}</span></label>
            </div>
            <p className="control-definition">{t("深空观测影像来自欧洲南方天文台、哈勃望远镜及巡天项目，只在可见光相机模式显示。辨认尺度增强会放大角尺寸过小的影像，但不会改变物理模型；关闭后恢复计算角尺度。")}</p>
            <div className="scope-cards">
              <button type="button" className={scope === "galaxy-prediction" ? "is-active" : ""} onClick={() => setScope("galaxy-prediction")}><strong>{t("银河预测天幕")}</strong><small>{t("太阳附近实测亮星；其余由三维模型推断")}</small></button>
              <button type="button" className={scope === "numerical-benchmark" ? "is-active" : ""} onClick={() => setScope("numerical-benchmark")}><strong>{t("数值核验层")}</strong><small>{t("只检查投影和测光；不代表银河")}</small></button>
            </div>
            <p className="control-definition">{t("银河坐标网格表示以银河中心坐标轴为基准的经纬角线，只帮助判断视线方向，不表示恒星或银河辉光。")}</p>
            </>}
          </div>
        )}

        {activePanel === "location" && (
          <div className="panel-body location-panel">
            <div className="panel-heading"><div><span>{t("观察者位置")}</span><h2>{t("银河盘导航")}</h2></div><button type="button" onClick={closePanel} aria-label={t("关闭位置设置")}><FlightIcon name="close" size={18}/></button></div>
            {encounter && <p className="map-hint location-origin">{en?'Map shows your departure site. Moving exits the close-up.':'星图显示近景前的出发位置。移动后会退出近景。'}</p>}
            <button className="begin-flight" type="button" onClick={()=>flight.begin()}>
              <FlightIcon name="flight" size={18}/>{en?'Fly along sight':'沿准星自由飞行'}<kbd>F</kbd>
            </button>
            <p className="map-hint">{en?'W / S forward and back · A / D sideways · Q / E down and up. Drag to steer. Flight pauses time.':'按住 W / S 前进或后退，A / D 横移，Q / E 下降或上升。拖动转向。飞行时暂停模拟时间。'}</p>
            <GalaxyMinimap camera={encounter?.origin.view.camera ?? camera} position={navigationPosition} onMove={moveObserver} onScrub={setIsPositionScrubbing}/>
            <dl className="position-readout">
              {(['x','y','z'] as const).map(axis => <div key={axis}>
                <dt>{axis.toUpperCase()}</dt>
                <dd>{formatParsec(navigationPosition[axis],locale)}</dd>
              </div>)}
              <dt>pc</dt>
            </dl>
            <p className="map-hint">{en?'Drag to move on the disc at Z = 0. Moving resets time.':'拖动星图可在盘面上定位，Z 归零。移动后时间重置。'}</p>
            {!earthActive && !closeLens && scope==='galaxy-prediction' && <div className="map-actions">
              <button type="button" role="switch" aria-checked={centreLocked} className="centre-lock"
                disabled={!centreLocked && galactocentricRadiusParsec(observerPositionParsec) < 1e-9}
                onClick={toggleCentreLock}>
                {en ? 'Track centre' : '锁定银心'}<i aria-hidden="true"/>
              </button>
              <CopyViewButton link={currentViewLink}/>
            </div>}
            <section className="observer-presets" aria-label={t("观察位置跳转")}>
              <h3>{en?'Destinations':'快速抵达'}</h3>
              <div>
                {observerPresets.map(preset=><button key={preset.id} type="button" data-guide={preset.id==='inner-disc'?'positions':undefined}
                  aria-pressed={!earthSettings && site?.id===preset.id} title={t(preset.description)}
                  onClick={()=>visitPreset(preset)}>
                  <strong>{t(preset.name)}</strong>
                  <span>{(galactocentricRadiusParsec(preset.position)/1000).toFixed(2)} kpc</span>
                </button>)}
                <button type="button" aria-pressed={earthActive} onClick={()=>visitEarth()}>
                  <strong>{en?'Earth':'地球观测'}</strong><FlightIcon name="globe" size={16}/>
                </button>
                <button type="button" className="cluster-stop" aria-pressed={atCluster} onClick={visitCluster}>
                  <strong>{en?'Nuclear cluster':'核星团'}</strong><span>20 pc</span>
                </button>
                <button type="button" className="lens-stop" onClick={()=>enterLens(liveCompactObjects.find(o=>o.id==='sgr-a-star')!,sideTilt,true)}>
                  <strong>{en?'Sgr A* close-up':'银心黑洞近景'}</strong><FlightIcon name="orbit" size={16}/>
                </button>
              </div>
            </section>
            <PositionDials position={navigationPosition} onMove={moveObserver} onScrub={setIsPositionScrubbing}/>
            <details className="coordinate-notes">
              <summary>{en?'Coordinates and parallax':'坐标与视差'}</summary>
              <p>{en?'The centre is the origin. Negative X points to the Sun at the reference epoch. Positive Z is above the disc. Distances are measured from the centre in parsecs (pc) or kiloparsecs (kpc).':'以银心为原点，X 轴负方向指向参考时刻的太阳，Z 轴正方向指向银盘上方。地点旁的距离以银心为起点，单位为千秒差距（kpc）。'}</p>
            <p className="control-definition coordinate-definition">{t("银河方位表示观察者绕银河中心所处的角度，决定站在哪里；它与观察方位不同，后者只决定朝哪里看。单位为度。当前轨道速度为 ")}{observerSpeedKilometresPerSecond.toFixed(1)}{t(" 千米/秒，方向由三维速度分量共同决定。")}</p>
            <p className="control-definition coordinate-definition">{t("视点移动造成的方向变化称为视差：附近恒星会明显改写原有星座形状，遥远星系只会轻微移动。半人马座 A 是约 380 万秒差距外的星系，不是附近的半人马座恒星；从太阳位置向内移动约 3,200 秒差距时，它的方向变化通常不到约 0.05°。")}</p>
            </details>
          </div>
        )}

        {activePanel==='cosmos'&&<div className="panel-body cosmos-panel">
          <div className="panel-heading">
            <div><span>{en?'Objects':'观测目标'}</span><h2>{en?'Deep-sky atlas':'深空图鉴'}</h2></div>
            <button type="button" onClick={closePanel} aria-label={en?'Close atlas':'关闭图鉴'}><FlightIcon name="close"/></button>
          </div>
          <p>{en?'Select an object to aim, approach or fly past. Drag to steer at any time.':'选择天体后可以定位、飞近或掠过。飞行中随时拖动星空接管方向。'}</p>
          <h3>{language==='en'?'Black holes':'黑洞与引力'}</h3>
          <div className="cosmos-grid compact-list">{liveCompactObjects.map(object=><button key={object.id} onClick={()=>focusCompact(object)}><strong>{language==='en'?object.nameEn:object.name}</strong><small>{object.massSolar.toLocaleString(locale)} {language==='en'?'solar masses':'个太阳质量'}</small></button>)}</div>
          <h3>{language==='en'?'Observed nebulae and galaxies':'星云与星系实拍'}</h3>
          <div className="cosmos-grid">{[...deepSkyTargetsById.values()].filter(target=>target.image).map(target=><button key={target.id} onClick={()=>focusDeepSky(target)}><img src={target.image!.imagePath} alt="" loading="lazy"/><strong>{en && target.nameEn ? target.nameEn : t(target.name)}</strong></button>)}</div>
          <h3>{en?'Stellar surfaces':'恒星近访'}</h3>
          <div className="surface-list">
            {destinations.filter(target=>target.kind==='star').map(target=>
              <button type="button" key={target.id} onClick={()=>selectSearchResult({id:target.id,kind:'star'})}>
                <i aria-hidden="true" data-star={target.id}/><strong>{en?target.nameEn:target.name}</strong>
                <small>{stellarSurfaces.find(surface=>surface.id===target.id)?.radius??1} R☉</small>
              </button>)}
          </div>
          <p>{en?'R☉ is the nominal solar radius. Surface textures are illustrations.':'半径以太阳半径为单位。星面纹理为示意。'}</p>
          <a href="/data/space-flight.md" target="_blank" rel="noreferrer">{en?'Flight and close-range models ↗':'飞行与近距离成像说明 ↗'}</a>
          <a href="/data/galaxy-structure-and-gravity.md" target="_blank" rel="noreferrer">{language==='en'?'Model assumptions and sources':'模型约定与数据来源 ↗'}</a>
        </div>}
        {activePanel === "physics" && (
          <div className="panel-body physics-panel">
            <div className="panel-heading"><div><span>{t("科学状态")}</span><h2>{t("物理与数据来源")}</h2></div><button type="button" onClick={closePanel} aria-label={t("关闭物理状态")}><FlightIcon name="close" size={18}/></button></div>
            {scope === "galaxy-prediction" && !nearLens && <DustSightline position={fieldPosition}
              camera={camera} mode={observationMode} setMode={setObservationMode} surveys={surveys} onCentre={aimAtNucleus} />}
            {stellarLayers}
            {scope==='galaxy-prediction' ? <section className="source-counts">
              <h3>{en?'All-sky star sample':'全天星点样本'}</h3>
              <dl>
                <div><dt>{en?'Catalogue':'星表记录'}</dt><dd>{waitingForStars ? '…' : catalogueCount.toLocaleString(locale)}</dd></div>
                <div><dt>{en?'Simulated':'模型星点'}</dt><dd>{!includeModel ? '0' : waitingForStars ? '…' : modelCount.toLocaleString(locale)}</dd></div>
              </dl>
              <p>{en?'The field of view, brightness and horizon limit what you can see.':'这些星点分布在整个天球上。实际能看到多少，取决于视场、亮度和地平线。'}</p>
            </section> : <p>{en?'Numerical check with reference stars. The Galactic model is off.':'当前使用参考恒星核验数值，未显示银河预测天幕。'}</p>}
            <div className="data-count"><strong>{observedCatalogueCount.toLocaleString(locale)}</strong><span>{en?'searchable stars':'颗可查询恒星'}</span></div>
            <div className="data-layer-list">
              <div><i className="observed" /><span><strong>{language==='en'?'Nearby stellar supplement':'近邻恒星补充'}</strong><small>{language==='en'?`${nearbyStars.length} SIMBAD entries within 10 pc, including Proxima Centauri and Barnard’s Star. Adds faint neighbours and enriches overlapping Gaia entries without drawing them twice; this is not a complete census.`:`SIMBAD 补充太阳周围 10 秒差距内的 ${nearbyStars.length} 条恒星资料，包含比邻星和巴纳德星。补入暗弱近邻，并合并已有 Gaia 记录；这仍不是完整近邻星表。`}</small></span></div>
              <div><i className="observed" /><span><strong>{t("直接观测")}</strong><small>{t("耶鲁亮星表补足 6.5 星等以内的最亮恒星；Gaia 第三批数据提供 6.5 至 8.5 星等（表示从观测位置看到的亮度，数值越小越亮）的恒星，具备完整六维相空间的 ")}{gaiaMagnitudes ? t(`${(gaiaMagnitudes?.length ?? 0).toLocaleString(locale)} 颗恒星`) : gaiaCatalogueState === "loading" ? t("载入中") : t("载入失败")}{t("。六维相空间表示三个位置分量与三个速度分量。")}</small></span></div>
              <div><i className="inferred" /><span>
                <strong>{en?'Which stars are simulated?':'哪些星点来自模拟？'}</strong>
                <small>{en
                  ? 'The combined view fades the local Gaia sample with distance from the Sun. Elsewhere, the density of the disc and bulge and the local luminosity function set the star counts and brightness. Dust attenuation uses 3D survey reconstructions where available and a Galactic model elsewhere.'
                  : '在「星表与模型」中，太阳附近的 Gaia 样本随观测点远离太阳而淡出。其他区域的星点数量和亮度由银盘、核球密度和近邻恒星光度分布估算。尘埃消光优先采用巡天资料重建的三维分布，资料不足处由模型补全。'}</small>
              </span></div>
              <div><i className="inferred" /><span><strong>{t("模型推断")}</strong><small>{modelStarCount.toLocaleString(locale)}{t(" 个恒星族群示踪点；银河盘、厚盘、棒、核球与核星盘连续辐射场。")}</small></span></div>
              <div><i className="observed" /><span><strong>{t("银河系外天体")}</strong><small>{cataloguedExtragalacticSources.length}{t(" 个有目录约束的近邻星系，加上 ")}{statisticalBackgroundGalaxies.length.toLocaleString(locale)}{t(" 个统计背景星系；距离、角大小和银河尘埃随视点重算。")}</small></span></div>
              <div><i className="observed" /><span><strong>{t("深空观测影像")}</strong><small>{deepSkyImageSources.length}{t(" 个天文观测影像；三张改用完整宽视场照片，图幅与朝向按来源说明投影。照片色彩不代表裸眼颜色。")}</small></span></div>
              <div><i className="uncertain" /><span><strong>{t("不确定部分")}</strong><small>{t("远离太阳的单颗恒星身份、螺旋臂细节和全银河尘埃小尺度结构；属于统计近似，尚未完成全银河校准，不保证具体星座。")}</small></span></div>
            </div>
            <details className="model-details"><summary>{en?"How this view is calculated":"当前画面如何计算"}</summary><div className="physics-readout"><div><span>{t("当前画面")}</span><strong>{scope === "galaxy-prediction" ? (includeModel ? t("实测、统计推断与系外天体叠加") : en?"Catalogue objects and modelled diffuse light":"目录天体与模拟银河光带") : t("确定性数值核验")}</strong></div><div><span>{t("逐星三维重投影")}</span><strong>{t("已启用；恒星位置减去观察者位置后重新投向相机")}</strong></div><div><span>{t("三维尘埃")}</span><strong>{scope === "galaxy-prediction" ? t("逐视线积分；波长相关红化") : t("核验层不接入")}</strong></div><div><span>{t("未分辨星光")}</span><strong>{scope === "galaxy-prediction" ? t("发光与吸收联合积分；中心核区加密") : t("核验层不注入")}</strong></div><div><span>{t("运动")}</span><strong>{t("Gaia 实测速度与族群初态传播；观察者跃蛙积分")}</strong></div><div><span>{t("时间")}</span><strong>{t(formatTimeYears(simulationTimeYears, locale))} · {new Intl.NumberFormat(locale).format(10 ** timeSpeedPower)}{t(" 年/秒")}</strong></div><div><span>{t("位置驱动视觉参数")}</span><strong>{t("无；响应只由感光和大气决定")}</strong></div></div>
            </details>
            <details className="model-details"><summary>{en?"Model assumptions":"模型假设与精度"}</summary>
              <p>{t("银河光采用分段发光与吸收的解析积分，计入光源所在分段自身的尘埃遮挡。视点和恒星运动连续重投影；计算中的尘埃与背景暂用最近结果，并显示更新状态。")}</p>
              <p>{t("行星地景独立于银河盘，远景与近地面共同使用相机射线投影。地貌是艺术素材，不是指定行星的实测地形。")}</p>
              <p>{t("连续银河光、点源亮度和大气仍是可视化近似；没有完成统一绝对测光标定、恒星样本完备性校准及两类星光的严格去重。恒星运动仍采用直线外推，时间越长误差可能越大。")}</p>
              <a href="/data/SCIENCE_DISPLAY_UPDATE.md">{t("模型、近似与依据")}</a>
            </details>
            <details className="model-details"><summary>{t("观测照片署名")}</summary>
              <p><a href="https://www.eso.org/public/images/eso1723a/" target="_blank" rel="noreferrer">{t("猎户座星云")}</a>：ESO/G. Beccari</p>
              <p><a href="https://www.eso.org/public/images/eso1119b/" target="_blank" rel="noreferrer">{t("欧米茄星团")}</a>：ESO/INAF-VST/OmegaCAM. Acknowledgement: A. Grado, L. Limatola/INAF-Capodimonte Observatory</p>
              <p><a href="https://esahubble.org/images/heic1502b/" target="_blank" rel="noreferrer">{t("仙女座星系")}</a>：NASA, ESA, Digitized Sky Survey 2 (Acknowledgement: Davide De Martin)</p>
              <p>{t("以上三张按")}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">{t("署名许可第四版")}</a>{t("使用；显示时做天空底色扣除与边缘渐隐。")}<a href="https://www.eso.org/public/copyright/" target="_blank" rel="noreferrer">{t("欧洲南方天文台条款")}</a> · <a href="https://esahubble.org/copyright/" target="_blank" rel="noreferrer">{t("欧洲空间局哈勃条款")}</a></p>
              <p>{t("昴星团：NASA, ESA, AURA/Caltech, Palomar Observatory；")}<a href="https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-45/" target="_blank" rel="noreferrer">{t("来源说明")}</a>。</p>
            </details>
            <details className="model-details"><summary>{t("仍未完成的严格生产验证")}</summary><p>{t("当前版本已经能生成物理来源明确的银河天幕，但完整生产声明仍需要银河旋转曲线、星数分布、太阳位置全天亮度、内银河红外星数和尘埃后验样本的联合验收。尚未完成的项目不会让画面变空，而会继续作为不确定性显示。")}</p><ul className="compact-blockers">{productionRenderBlockers.slice(0, 4).map((blocker) => <li key={blocker}>{t(blocker)}</li>)}</ul><a href="/data/resolved-foreground.md" target="_blank" rel="noreferrer">{en?'How foreground stars and dust are modelled ↗':'近景恒星与尘埃的计算方法 ↗'}</a><a href="/data/PHYSICAL_MODEL_AND_DATA_ARCHITECTURE.md">{t("查看完整物理架构与数据来源")}</a><a href="/data/gaia-dr3-bright-6d-source.json">{t("查看 Gaia 六维样本来源与筛选条件")}</a><a href="/data/deep-sky-image-sources.json">{t("查看深空影像来源与色彩说明")}</a><a href="/data/terrain-asset-source.json">{t("查看行星地貌素材与投影说明")}</a></details>
          </div>
        )}
      </aside>

      <footer className="planetarium-statusbar">
        <button type="button" className="site-indicator" onClick={()=>selectPanel('location')} title={t('位置跳转')}>
          <FlightIcon name={earthSettings?'globe':'pin'} size={20}/>
          <span>
            <strong>{siteName}<FlightIcon name="right" size={13}/></strong>
            <small>{earthSettings&&earthView
              ? [earthSettings.latitudeDegrees.toFixed(2)+'°',earthSettings.longitudeDegrees.toFixed(2)+'°',earthView.distanceAu.toFixed(3)+' AU'].join('  /  ')
              : localBody ? relativePositionLabel(pilotPoint,localBody)
              : drawnModel ? (en?'Distance ':'距离 ')+distanceLabel(vectorLength(relativeTo(pilotPoint,drawnModel)))
              : [observerPositionParsec.x,observerPositionParsec.y,observerPositionParsec.z].map(v=>formatParsec(v)).join('  /  ')+' pc'}</small>
          </span>
        </button>
        <div className="view-readout">
          <button type="button" className="optic-indicator" onClick={()=>{setViewSection('light');selectPanel('view');}}>
            <strong>{scope!=='galaxy-prediction'?t('核验层'):closeLens?
              (!showDisc?(en?'Lens only':'仅看透镜'):blackHoleArtistic?(en?'Illustrative disc':'吸积盘示意'):(en?'Physical model':'物理模型'))
              : drawnModel ? modelLabel(drawnModel,en) : t(observationModeLabel(observationMode))}
            {!closeLens && !drawnModel && scope==='galaxy-prediction' && (!includeModel
              ? <span> · {en?'Catalogue':'仅用星表'}</span>
              : observationMode==='camera' && <span> · {galaxyColourGrade==='immersive'?t('沉浸增强'):t('观测映射')}</span>)}</strong>
            <small>{altitudeLabel}{altitude.toFixed(1)}° <i/> {t("视场角 ")}{fieldAngle}</small>
          </button>
          <button className="tutorial-trigger" type="button" onClick={startTutorial} aria-label={t('新手教程')} title={t('新手教程')}><FlightIcon name="guide" size={21}/></button>
        </div>
      </footer>
      {!minimalInterface && !flight.active && !touring && !activePanel && !searchOpen && (centreLocked || discOrigin) && <div className="trip-actions">
        {closeLens && <button type="button" className="locked-indicator lens-reopen" onClick={reopenLens}>
          <FlightIcon name="sliders" size={15}/>{en?'Lens settings':'近景参数'}
        </button>}
        {discOrigin && <button type="button" className="locked-indicator" onClick={returnToDisc}>
          <FlightIcon name="reset" size={15}/>{closeLens?(en?'Leave close-up':'退出近景'):en?'Return to departure':'返回出发点'}
        </button>}
        {centreLocked && <button type="button" className="locked-indicator"
        title={en?'Release tracking':'解除中心锁定'} onClick={toggleCentreLock}><FlightIcon name="target" size={15}/>{t('中心已锁定')}<FlightIcon name="close" size={14}/></button>}
      </div>}
    </main>
  );
}
