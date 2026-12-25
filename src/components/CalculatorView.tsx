import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightCircle,
  Calculator,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Info,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api, type EnrichedSite } from '../api';
import { MoistureArcGauge, TemperatureArcGauge } from './VisualGauges';
import { formatTempExact } from '@shared/stageEngine';
import { validateCheckInput } from '@shared/validation';
import {
  getBrowserTimeZone,
  methodLabel,
  MOISTURE_LABELS,
  PH_METHOD_LABELS,
  SMELL_LABELS,
} from '../utils/format';
import {
  COMPOST_METHODS,
  type AmbientWeatherOption,
  type AppearanceOption,
  type BatchAnalysis,
  type BiologicalSignOption,
  type BrownsToGreensRatioOption,
  type CheckRecord,
  type ChoppedOption,
  type CompostMethod,
  type CoverStatusOption,
  type DrainageOption,
  type GuidanceRule,
  type IntendedUse,
  type LastTurnedOption,
  type MoistureLevel,
  type MoistureMeterMethod,
  type PestOption,
  type PhTestMethod,
  type Pile,
  type PileSizeOption,
  type SmellOption,
  type StageAssessment,
  type StructureOption,
  type TemperatureLocation,
  type TemperatureReading,
  type TemperatureUnit,
} from '@shared/types';

const GREENS_LIST = [
  'Fruit and vegetable scraps',
  'Fresh grass clippings',
  'Coffee grounds',
  'Garden trimmings',
  'Herbivore manure (cow/horse/rabbit)',
];

const BROWNS_LIST = [
  'Dry leaves',
  'Straw / hay',
  'Untreated wood chips',
  'Shredded plain cardboard',
  'Sawdust / wood shavings',
  'Coco coir / bedding',
];

const ALL_METHOD_PILLS: Array<{ value: CompostMethod; label: string }> = [
  { value: 'hot_pile', label: 'Hot pile' },
  { value: 'bin', label: 'Backyard bin' },
  { value: 'tumbler', label: 'Tumbler' },
  { value: 'worm_bin', label: 'Worm bin' },
  { value: 'passive_pile', label: 'Passive pile' },
  { value: 'in_vessel', label: 'In-vessel' },
  { value: 'windrow', label: 'Windrow' },
  { value: 'not_sure', label: 'Not sure' },
];

function startDateFromAgeDays(ageDaysStr: string): string | undefined {
  const days = Number(ageDaysStr);
  if (!days || Number.isNaN(days) || days <= 0) return undefined;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

interface CalcResult {
  pile: Pile;
  previewCheck: CheckRecord;
  historyChecksIncluded: number;
  assessment: StageAssessment;
  analysis: BatchAnalysis;
  applicableRules: GuidanceRule[];
  saved: boolean;
}

export function CalculatorView({
  sites,
  preferredUnit,
  initialPileId,
  onOpenReports,
  onSavedToPile,
  onNotify,
}: {
  sites: EnrichedSite[];
  preferredUnit: TemperatureUnit;
  initialPileId?: string | null;
  onOpenReports?: () => void;
  onSavedToPile: (pileId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const editablePiles = sites
    .filter((s) => s.role === 'owner' || s.role === 'editor')
    .flatMap((s) => s.piles.map((p) => ({ ...p, siteName: s.name })));

  const initialPile = editablePiles.find((p) => p.id === initialPileId) || null;

  const [selectedPileId, setSelectedPileId] = useState<string>(initialPile?.id || '');
  const [method, setMethod] = useState<CompostMethod>(initialPile?.method || 'hot_pile');
  const [intendedUse, setIntendedUse] = useState<IntendedUse>(
    initialPile?.intendedUse || 'garden'
  );

  // Temperature
  const [showThermometer, setShowThermometer] = useState(false);
  const [didNotMeasureTemp, setDidNotMeasureTemp] = useState(false);
  const [tempValue, setTempValue] = useState('');
  const [tempUnit, setTempUnit] = useState<TemperatureUnit>(preferredUnit);
  const [tempLocation, setTempLocation] = useState<TemperatureLocation>('center');
  const [tempCustomLoc, setTempCustomLoc] = useState('');
  const [thermometerDevice, setThermometerDevice] = useState('');
  const [tempDescriptive, setTempDescriptive] =
    useState<CheckRecord['temperatureDescriptive']>('unknown');

  // Moisture
  const [moistureLevel, setMoistureLevel] = useState<MoistureLevel>('not_checked');
  const [useMoistureMeter, setUseMoistureMeter] = useState(false);
  const [moistureMeterPercent, setMoistureMeterPercent] = useState('');
  const [moistureMeterDevice, setMoistureMeterDevice] = useState('');
  const [moistureMeterMethod, setMoistureMeterMethod] = useState<MoistureMeterMethod | ''>('');

  // pH
  const [phTestMethod, setPhTestMethod] = useState<PhTestMethod>('not_tested');
  const [phValue, setPhValue] = useState('');
  const [phKitName, setPhKitName] = useState('');
  const [phKitColorLabel, setPhKitColorLabel] = useState('');

  // Smell & Appearance
  const [smell, setSmell] = useState<SmellOption>('not_checked');
  const [smellNotes, setSmellNotes] = useState('');
  const [appearance, setAppearance] = useState<AppearanceOption | ''>('');

  // Environment, age, biology & lab precision inputs
  const [ageBucket, setAgeBucket] = useState<string>('');
  const [pileSize, setPileSize] = useState<PileSizeOption>('unknown');
  const [ambientWeather, setAmbientWeather] = useState<AmbientWeatherOption>('unknown');
  const [coverStatus, setCoverStatus] = useState<CoverStatusOption>('unknown');
  const [brownsToGreensRatio, setBrownsToGreensRatio] =
    useState<BrownsToGreensRatioOption>('unknown');
  const [biologicalSigns, setBiologicalSigns] = useState<BiologicalSignOption[]>([]);
  const [cnRatio, setCnRatio] = useState('');
  const [oxygenPercent, setOxygenPercent] = useState('');
  const [ecMsCm, setEcMsCm] = useState('');

  // Turning, structure, materials & notes
  const [lastTurned, setLastTurned] = useState<LastTurnedOption>('unknown');
  const [structure, setStructure] = useState<StructureOption>('unknown');
  const [drainage, setDrainage] = useState<DrainageOption>('unknown');
  const [pests, setPests] = useState<PestOption[]>([]);
  const [greensAdded, setGreensAdded] = useState<string[]>([]);
  const [brownsAdded, setBrownsAdded] = useState<string[]>([]);
  const [largePiecesChopped, setLargePiecesChopped] = useState<ChoppedOption>('unknown');
  const [materialsVolumeNote, setMaterialsVolumeNote] = useState('');
  const [notes, setNotes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [showFullDetails, setShowFullDetails] = useState(false);
  const [result, setResult] = useState<CalcResult | null>(null);
  const [lastCalculatedSig, setLastCalculatedSig] = useState<string>('');
  const [saveTargetPileId, setSaveTargetPileId] = useState<string>(
    initialPile?.id || editablePiles[0]?.id || ''
  );

  const currentInputSig = JSON.stringify({
    method,
    intendedUse,
    ageBucket,
    pileSize,
    ambientWeather,
    coverStatus,
    tempValue,
    tempUnit,
    tempLocation,
    tempDescriptive,
    moistureLevel,
    moistureMeterPercent,
    smell,
    structure,
    drainage,
    lastTurned,
    appearance,
    brownsToGreensRatio,
    largePiecesChopped,
    greensAdded,
    brownsAdded,
    biologicalSigns,
    pests,
    phTestMethod,
    phValue,
    phKitColorLabel,
    cnRatio,
    oxygenPercent,
    ecMsCm,
  });
  const inputsChangedSinceCalc = Boolean(result && lastCalculatedSig && lastCalculatedSig !== currentInputSig);

  useEffect(() => {
    if (!initialPileId) return;
    const match = editablePiles.find((p) => p.id === initialPileId);
    if (match) {
      setSelectedPileId(match.id);
      setSaveTargetPileId(match.id);
      setMethod(match.method);
      setIntendedUse(match.intendedUse);
    }
  }, [initialPileId]);

  function toggleBioSign(item: BiologicalSignOption) {
    if (item === 'none_noticed') {
      setBiologicalSigns(biologicalSigns.includes('none_noticed') ? [] : ['none_noticed']);
      return;
    }
    const clean = biologicalSigns.filter((b) => b !== 'none_noticed');
    setBiologicalSigns(clean.includes(item) ? clean.filter((b) => b !== item) : [...clean, item]);
  }

  // Live Precision Meter (counts answered questions out of 12)
  const answeredCount = [
    method !== 'not_sure',
    ageBucket !== '',
    pileSize !== 'unknown' || ambientWeather !== 'unknown' || coverStatus !== 'unknown',
    Boolean(intendedUse),
    tempValue.trim() !== '' || tempDescriptive !== 'unknown',
    moistureLevel !== 'not_checked' || moistureMeterPercent.trim() !== '',
    smell !== 'not_checked' || structure !== 'unknown' || drainage !== 'unknown',
    lastTurned !== 'unknown',
    appearance !== '',
    brownsToGreensRatio !== 'unknown' ||
      largePiecesChopped !== 'unknown' ||
      greensAdded.length > 0 ||
      brownsAdded.length > 0,
    biologicalSigns.length > 0 || pests.length > 0,
    phTestMethod !== 'not_tested' ||
      cnRatio.trim() !== '' ||
      oxygenPercent.trim() !== '' ||
      ecMsCm.trim() !== '',
  ].filter(Boolean).length;

  const accuracyTier =
    answeredCount >= 10
      ? { label: 'Expert Precision (±10%)', color: '#155334' }
      : answeredCount >= 7
        ? { label: 'High Precision (±13%)', color: '#1f6e43' }
        : answeredCount >= 4
          ? { label: 'Good Precision (±17%)', color: '#b45309' }
          : { label: 'Basic Estimate (±26%)', color: '#6b7280' };

  function handleSelectBatch(pileId: string) {
    setSelectedPileId(pileId);
    setResult(null);
    if (pileId) {
      setSaveTargetPileId(pileId);
      const found = editablePiles.find((p) => p.id === pileId);
      if (found) {
        setMethod(found.method);
        setIntendedUse(found.intendedUse);
      }
    }
  }

  function toggleList(list: string[], setList: (v: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  function togglePest(item: PestOption) {
    if (item === 'no_pests') {
      setPests(pests.includes('no_pests') ? [] : ['no_pests']);
      return;
    }
    const withoutNone = pests.filter((p) => p !== 'no_pests');
    setPests(
      withoutNone.includes(item)
        ? withoutNone.filter((x) => x !== item)
        : [...withoutNone, item]
    );
  }

  function buildCheckPayload(overrides?: {
    tempVal?: string;
    tempDesc?: CheckRecord['temperatureDescriptive'];
    moist?: MoistureLevel;
    moistPct?: string;
    sm?: SmellOption;
    app?: AppearanceOption | '';
    phVal?: string;
    phMethod?: PhTestMethod;
    size?: PileSizeOption;
    weather?: AmbientWeatherOption;
    cover?: CoverStatusOption;
    bgRatio?: BrownsToGreensRatioOption;
    turned?: LastTurnedOption;
    struct?: StructureOption;
    drain?: DrainageOption;
    chopped?: ChoppedOption;
    greens?: string[];
    browns?: string[];
    bio?: BiologicalSignOption[];
    pestsList?: PestOption[];
    cnVal?: string;
    o2Val?: string;
    ecVal?: string;
  }) {
    const tVal = overrides?.tempVal !== undefined ? overrides.tempVal : tempValue;
    const tDesc = overrides?.tempDesc !== undefined ? overrides.tempDesc : tempDescriptive;
    const mLvl = overrides?.moist !== undefined ? overrides.moist : moistureLevel;
    const mPctStr = overrides?.moistPct !== undefined ? overrides.moistPct : moistureMeterPercent;
    const smVal = overrides?.sm !== undefined ? overrides.sm : smell;
    const appVal = overrides?.app !== undefined ? overrides.app : appearance;
    const pMethod = overrides?.phMethod !== undefined ? overrides.phMethod : phTestMethod;
    const pVal = overrides?.phVal !== undefined ? overrides.phVal : phValue;
    const cnStr = overrides?.cnVal !== undefined ? overrides.cnVal : cnRatio;
    const o2Str = overrides?.o2Val !== undefined ? overrides.o2Val : oxygenPercent;
    const ecStr = overrides?.ecVal !== undefined ? overrides.ecVal : ecMsCm;

    const parsedTemps: TemperatureReading[] =
      !didNotMeasureTemp && tVal.trim() !== ''
        ? [
            {
              id: `calc_t_${Date.now()}`,
              value: Number(tVal),
              unit: tempUnit,
              location: tempLocation,
              customLocation: tempLocation === 'custom' ? tempCustomLoc.trim() : undefined,
              thermometerDevice: thermometerDevice.trim() || undefined,
            },
          ]
        : [];

    return {
      observedAt: new Date().toISOString(),
      source: 'manual',
      temperatureReadings: parsedTemps,
      temperatureDescriptive: didNotMeasureTemp ? 'unknown' : tDesc,
      moistureLevel: mLvl,
      moistureMeterPercent: mPctStr.trim() !== '' ? Number(mPctStr) : null,
      moistureMeterDevice: mPctStr.trim() !== '' ? moistureMeterDevice : '',
      moistureMeterMethod: mPctStr.trim() !== '' ? moistureMeterMethod : '',
      phTestMethod: pMethod,
      phValue: pMethod !== 'not_tested' && pVal.trim() !== '' ? Number(pVal) : null,
      phKitName: pMethod !== 'not_tested' ? phKitName : '',
      phKitColorLabel: pMethod !== 'not_tested' ? phKitColorLabel : '',
      smell: smVal,
      smellNotes: smVal === 'other' ? smellNotes : '',
      appearance: appVal,
      appearancePhotoUrls: [],
      lastTurned: overrides?.turned ?? lastTurned,
      structure: overrides?.struct ?? structure,
      drainage: overrides?.drain ?? drainage,
      greensAdded: overrides?.greens ?? greensAdded,
      brownsAdded: overrides?.browns ?? brownsAdded,
      materialsVolumeNote,
      largePiecesChopped: overrides?.chopped ?? largePiecesChopped,
      pests: overrides?.pestsList ?? pests,
      pestNotes: '',
      pileSize: overrides?.size ?? pileSize,
      ambientWeather: overrides?.weather ?? ambientWeather,
      coverStatus: overrides?.cover ?? coverStatus,
      brownsToGreensRatio: overrides?.bgRatio ?? brownsToGreensRatio,
      biologicalSigns: overrides?.bio ?? biologicalSigns,
      cnRatio: cnStr.trim() !== '' ? Number(cnStr) : null,
      cnRatioSource: cnStr.trim() !== '' ? 'measured' : '',
      oxygenPercent: o2Str.trim() !== '' ? Number(o2Str) : null,
      ecMsCm: ecStr.trim() !== '' ? Number(ecStr) : null,
      notes,
    };
  }

  async function runCalculation(customPayload?: {
    methodOverride?: CompostMethod;
    intendedUseOverride?: IntendedUse;
    startDateOverride?: string;
    checkOverride?: Record<string, unknown>;
  }) {
    const activeMethod = customPayload?.methodOverride || method;
    const activeUse = customPayload?.intendedUseOverride || intendedUse;
    const activeStart =
      customPayload?.startDateOverride !== undefined
        ? customPayload.startDateOverride
        : startDateFromAgeDays(ageBucket);
    const checkPayload = customPayload?.checkOverride || buildCheckPayload();
    const validation = validateCheckInput({
      observedAt: String(checkPayload.observedAt || new Date().toISOString()),
      temperatureReadings: (checkPayload.temperatureReadings as TemperatureReading[]) || [],
      moistureMeterPercent: checkPayload.moistureMeterPercent as number | null,
      phValue: checkPayload.phValue as number | null,
      phTestMethod: String(checkPayload.phTestMethod || 'not_tested'),
      phKitColorLabel: String(checkPayload.phKitColorLabel || ''),
      cnRatio: checkPayload.cnRatio as number | null,
      oxygenPercent: checkPayload.oxygenPercent as number | null,
      ecMsCm: checkPayload.ecMsCm as number | null,
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setCalculating(true);
    try {
      const res = await api.calculate({
        pileId: selectedPileId || undefined,
        method: activeMethod,
        intendedUse: activeUse,
        startDate: activeStart,
        check: checkPayload,
      });
      setResult(res);
      if (!customPayload?.checkOverride) {
        setLastCalculatedSig(currentInputSig);
      } else {
        setLastCalculatedSig('');
      }
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setCalculating(false);
    }
  }

  async function tryExample(preset: 'hot_healthy' | 'wet_smelly' | 'worm_bin') {
    setSelectedPileId('');
    setDidNotMeasureTemp(false);
    if (preset === 'hot_healthy') {
      setMethod('hot_pile');
      setAgeBucket('14');
      setPileSize('large');
      setAmbientWeather('mild');
      setCoverStatus('covered');
      setIntendedUse('garden');
      setShowThermometer(true);
      setTempValue('58');
      setTempUnit('C');
      setTempLocation('center');
      setTempDescriptive('hot');
      setMoistureLevel('damp');
      setMoistureMeterPercent('55');
      setSmell('earthy');
      setStructure('loose');
      setDrainage('none');
      setLastTurned('within_week');
      setAppearance('some_pieces_remain');
      setBrownsToGreensRatio('balanced_2_to_3');
      setLargePiecesChopped('yes');
      setGreensAdded(['Fruit and vegetable scraps', 'Coffee grounds']);
      setBrownsAdded(['Dry leaves', 'Shredded plain cardboard']);
      setBiologicalSigns(['steam_rising', 'white_fungi']);
      setPests(['no_pests']);
      setPhTestMethod('digital_meter');
      setPhValue('6.8');
      setCnRatio('');
      setOxygenPercent('');
      setEcMsCm('');
      const chk = buildCheckPayload({
        tempVal: '58',
        tempDesc: 'hot',
        moist: 'damp',
        moistPct: '55',
        sm: 'earthy',
        app: 'some_pieces_remain',
        size: 'large',
        weather: 'mild',
        cover: 'covered',
        bgRatio: 'balanced_2_to_3',
        turned: 'within_week',
        struct: 'loose',
        drain: 'none',
        chopped: 'yes',
        greens: ['Fruit and vegetable scraps', 'Coffee grounds'],
        browns: ['Dry leaves', 'Shredded plain cardboard'],
        bio: ['steam_rising', 'white_fungi'],
        pestsList: ['no_pests'],
        phMethod: 'digital_meter',
        phVal: '6.8',
        cnVal: '',
        o2Val: '',
        ecVal: '',
      });
      await runCalculation({
        methodOverride: 'hot_pile',
        intendedUseOverride: 'garden',
        startDateOverride: startDateFromAgeDays('14'),
        checkOverride: chk,
      });
    } else if (preset === 'wet_smelly') {
      setMethod('bin');
      setAgeBucket('45');
      setPileSize('small');
      setAmbientWeather('mild');
      setCoverStatus('open_exposed');
      setIntendedUse('garden');
      setShowThermometer(true);
      setTempValue('26');
      setTempUnit('C');
      setTempLocation('center');
      setTempDescriptive('warm');
      setMoistureLevel('very_wet');
      setMoistureMeterPercent('');
      setSmell('sour');
      setStructure('compact');
      setDrainage('lots_of_liquid');
      setLastTurned('over_week_ago');
      setAppearance('compact_or_clumpy');
      setBrownsToGreensRatio('too_many_greens');
      setLargePiecesChopped('no');
      setGreensAdded(['Fruit and vegetable scraps', 'Fresh grass clippings']);
      setBrownsAdded([]);
      setBiologicalSigns(['mold_pockets']);
      setPests(['flies']);
      setPhTestMethod('not_tested');
      setPhValue('');
      setCnRatio('');
      setOxygenPercent('');
      setEcMsCm('');
      const chk = buildCheckPayload({
        tempVal: '26',
        tempDesc: 'warm',
        moist: 'very_wet',
        moistPct: '',
        sm: 'sour',
        app: 'compact_or_clumpy',
        size: 'small',
        weather: 'mild',
        cover: 'open_exposed',
        bgRatio: 'too_many_greens',
        turned: 'over_week_ago',
        struct: 'compact',
        drain: 'lots_of_liquid',
        chopped: 'no',
        greens: ['Fruit and vegetable scraps', 'Fresh grass clippings'],
        browns: [],
        bio: ['mold_pockets'],
        pestsList: ['flies'],
        phMethod: 'not_tested',
        phVal: '',
        cnVal: '',
        o2Val: '',
        ecVal: '',
      });
      await runCalculation({
        methodOverride: 'bin',
        intendedUseOverride: 'garden',
        startDateOverride: startDateFromAgeDays('45'),
        checkOverride: chk,
      });
    } else {
      setMethod('worm_bin');
      setAgeBucket('45');
      setPileSize('medium');
      setAmbientWeather('mild');
      setCoverStatus('covered');
      setIntendedUse('potting_mix');
      setShowThermometer(true);
      setTempValue('21');
      setTempUnit('C');
      setTempLocation('center');
      setTempDescriptive('warm');
      setMoistureLevel('damp');
      setMoistureMeterPercent('');
      setSmell('earthy');
      setStructure('loose');
      setDrainage('none');
      setLastTurned('not_normally_turned');
      setAppearance('dark_and_crumbly');
      setBrownsToGreensRatio('balanced_2_to_3');
      setLargePiecesChopped('yes');
      setGreensAdded(['Fruit and vegetable scraps', 'Coffee grounds']);
      setBrownsAdded(['Shredded plain cardboard', 'Coco coir / bedding']);
      setBiologicalSigns(['earthworms_present']);
      setPests(['no_pests']);
      setPhTestMethod('test_strips');
      setPhValue('7.0');
      setCnRatio('');
      setOxygenPercent('');
      setEcMsCm('');
      const chk = buildCheckPayload({
        tempVal: '21',
        tempDesc: 'warm',
        moist: 'damp',
        moistPct: '',
        sm: 'earthy',
        app: 'dark_and_crumbly',
        size: 'medium',
        weather: 'mild',
        cover: 'covered',
        bgRatio: 'balanced_2_to_3',
        turned: 'not_normally_turned',
        struct: 'loose',
        drain: 'none',
        chopped: 'yes',
        greens: ['Fruit and vegetable scraps', 'Coffee grounds'],
        browns: ['Shredded plain cardboard', 'Coco coir / bedding'],
        bio: ['earthworms_present'],
        pestsList: ['no_pests'],
        phMethod: 'test_strips',
        phVal: '7.0',
        cnVal: '',
        o2Val: '',
        ecVal: '',
      });
      await runCalculation({
        methodOverride: 'worm_bin',
        intendedUseOverride: 'potting_mix',
        startDateOverride: startDateFromAgeDays('45'),
        checkOverride: chk,
      });
    }
  }

  async function handleCalculate(e: React.FormEvent) {
    e.preventDefault();
    await runCalculation();
  }

  async function handleSaveToBatch() {
    setSaving(true);
    try {
      const checkPayload = buildCheckPayload();
      const validation = validateCheckInput({
        observedAt: String(checkPayload.observedAt || new Date().toISOString()),
        temperatureReadings: (checkPayload.temperatureReadings as TemperatureReading[]) || [],
        moistureMeterPercent: checkPayload.moistureMeterPercent as number | null,
        phValue: checkPayload.phValue as number | null,
        phTestMethod: String(checkPayload.phTestMethod || 'not_tested'),
        phKitColorLabel: String(checkPayload.phKitColorLabel || ''),
        cnRatio: checkPayload.cnRatio as number | null,
        oxygenPercent: checkPayload.oxygenPercent as number | null,
        ecMsCm: checkPayload.ecMsCm as number | null,
      });
      if (!validation.valid) {
        setErrors(validation.errors);
        onNotify(Object.values(validation.errors)[0] || 'Please fix highlighted inputs first.', true);
        return;
      }

      // Match a pile with the SAME compost method so worm bins & hot piles NEVER mix in reports/graphs!
      const methodMatchedPile = editablePiles.find((p) => p.method === method);
      let targetId = selectedPileId || methodMatchedPile?.id || '';
      if (!targetId) {
        let siteId = sites.find((s) => s.role === 'owner' || s.role === 'editor')?.id;
        if (!siteId) {
          const siteRes = await api.createSite({
            name: 'My Compost',
            timeZone: getBrowserTimeZone(),
          });
          siteId = siteRes.site.id;
        }
        const pileRes = await api.createPile({
          siteId,
          name: `My ${methodLabel(method)}`,
          method,
          startDate: startDateFromAgeDays(ageBucket) || new Date().toISOString().slice(0, 10),
          intendedUse,
        });
        targetId = pileRes.pile.id;
      }
      await api.createCheck(targetId, checkPayload);
      onNotify(`Saved to Reports (${methodLabel(method)})!`);
      onSavedToPile(targetId);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadPdf() {
    if (!result) return;
    setDownloadingPdf(true);
    try {
      const res = await fetch('/api/calculate/pdf', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pile: result.pile,
          previewCheck: result.previewCheck,
          assessment: result.assessment,
          estimatedDaysRemaining: result.analysis.simple.estimatedCompletion || result.analysis.simple.estimatedDaysRemainingLabel,
          readinessPercentage: result.analysis.readiness.percentage,
          activeDaysRange: result.analysis.simple.activeDaysRange,
          curingDaysRange: result.analysis.simple.curingDaysRange,
          speedUpTip: result.analysis.simple.speedUpTip,
          daysBreakdown: result.analysis.simple.daysCalculationBreakdown,
          applicableRules: result.applicableRules,
        }),
      });
      if (!res.ok) throw new Error('Could not download PDF report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nsct-report-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('PDF report downloaded!');
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setDownloadingPdf(false);
    }
  }

  function handleReset() {
    setAgeBucket('');
    setPileSize('unknown');
    setAmbientWeather('unknown');
    setCoverStatus('unknown');
    setBrownsToGreensRatio('unknown');
    setBiologicalSigns([]);
    setCnRatio('');
    setOxygenPercent('');
    setEcMsCm('');
    setTempValue('');
    setThermometerDevice('');
    setTempDescriptive('unknown');
    setDidNotMeasureTemp(false);
    setShowThermometer(false);
    setMoistureLevel('not_checked');
    setUseMoistureMeter(false);
    setMoistureMeterPercent('');
    setPhTestMethod('not_tested');
    setPhValue('');
    setPhKitColorLabel('');
    setSmell('not_checked');
    setAppearance('');
    setLastTurned('unknown');
    setStructure('unknown');
    setDrainage('unknown');
    setPests([]);
    setGreensAdded([]);
    setBrownsAdded([]);
    setLargePiecesChopped('unknown');
    setMaterialsVolumeNote('');
    setNotes('');
    setErrors({});
    setResult(null);
  }

  return (
    <div className="form-stack" style={{ gap: 20 }}>
      {/* WELCOMING SCIENTIFIC HERO WITH 3 INSTANT EXAMPLES */}
      <section className="hero-banner" style={{ padding: '26px 32px' }} aria-label="NSCT Compost Calculator">
        <div>
          <div className="hero-eyebrow">
            <Calculator size={13} aria-hidden="true" /> NSCT · Full 12-Point Compost Science Analyzer
          </div>
          <h1 style={{ fontSize: 'clamp(1.6rem, 2.5vw, 2.15rem)', marginBottom: 8 }}>
            Precise Compost Diagnosis &amp; Days-to-Ready
          </h1>
          <p style={{ maxWidth: 640 }}>
            Answer as many of the <strong>12 simple tap questions</strong> below as you know —
            method, age, size, weather, temperature, moisture, smell, airflow, carbon:nitrogen mix,
            particle size, soil biology, and pH. The more you answer, the tighter your prediction!
          </p>

          <div className="row-wrap" style={{ marginTop: 14, gap: 8 }}>
            <button
              type="button"
              className="btn btn-light btn-sm"
              onClick={() => tryExample('hot_healthy')}
              disabled={calculating}
            >
              <Play size={14} /> Full Hot Pile (12/12)
            </button>
            <button
              type="button"
              className="btn btn-ghost-light btn-sm"
              onClick={() => tryExample('wet_smelly')}
              disabled={calculating}
            >
              Wet / Smelly Fix
            </button>
            <button
              type="button"
              className="btn btn-ghost-light btn-sm"
              onClick={() => tryExample('worm_bin')}
              disabled={calculating}
            >
              Worm Bin Example
            </button>
            {onOpenReports && (
              <button
                type="button"
                className="btn btn-ghost-light btn-sm"
                onClick={onOpenReports}
              >
                Reports &amp; Graphs <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
        <div className="hero-crest" style={{ width: 104, height: 104 }} aria-hidden="true">
          <img src="/nsct-logo.jpg" alt="" />
        </div>
      </section>

      <div className="calc-grid">
        {/* LEFT COLUMN: COMPLETE 12-QUESTION TAP-FRIENDLY COMPOST SCIENCE FORM */}
        <form
          className="card form-stack"
          noValidate
          onSubmit={handleCalculate}
          aria-label="Compost calculator input form"
        >
          <div className="row-between">
            <div>
              <h2 style={{ margin: 0, fontSize: '1.22rem' }}>12-Point Compost Assessment</h2>
              <span className="field-hint">
                Tap everything you observed — you can skip any question you didn&apos;t check.
              </span>
            </div>
            <div className="row-wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => runCalculation()}
                disabled={calculating}
              >
                <Calculator size={14} /> {calculating ? '...' : 'Calculate'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset}>
                <RotateCcw size={14} /> Clear
              </button>
            </div>
          </div>

          {/* LIVE PREDICTION ACCURACY METER */}
          <div
            className="card-subtle form-stack"
            style={{
              gap: 6,
              background: 'linear-gradient(135deg, #f3f9f5, #f9f6ee)',
              borderColor: '#cde2d3',
            }}
          >
            <div className="row-between">
              <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#14492e' }}>
                Prediction Accuracy: {answeredCount} / 12 questions answered
              </span>
              <span
                className="pill mono"
                style={{
                  background: '#ffffff',
                  border: `1px solid ${accuracyTier.color}`,
                  color: accuracyTier.color,
                  fontSize: '0.75rem',
                }}
              >
                {accuracyTier.label}
              </span>
            </div>
            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: '#e2ebe3',
                overflow: 'hidden',
              }}
              aria-hidden="true"
            >
              <div
                style={{
                  width: `${Math.round((answeredCount / 12) * 100)}%`,
                  height: '100%',
                  background: accuracyTier.color,
                  borderRadius: 999,
                  transition: 'width 240ms ease',
                }}
              />
            </div>
          </div>

          {Object.keys(errors).length > 0 && (
            <div className="callout callout-caution" role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{Object.values(errors)[0]}</span>
            </div>
          )}

          {/* SECTION A: SYSTEM & ENVIRONMENT */}
          <div className="section-eyebrow" style={{ marginTop: 4 }}>
            Part 1 · System, Age &amp; Environment
          </div>

          {/* Q1: COMPOST METHOD */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">1. What composting method are you using?</div>
            <div className="choice-grid">
              {ALL_METHOD_PILLS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={`choice-pill ${method === m.value ? 'selected' : ''}`}
                  onClick={() => {
                    setMethod(m.value);
                    setResult(null);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="field-hint" style={{ fontSize: '0.8rem' }}>
              {COMPOST_METHODS.find((m) => m.value === method)?.description}
            </div>
          </div>

          {/* Q2: PILE AGE */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">2. How long has this compost batch been running?</div>
            <div className="field-hint" style={{ fontSize: '0.79rem' }}>
              Helps diagnose slow decomposition (age alone never declares compost ready).
            </div>
            <div className="choice-grid">
              {(
                [
                  ['3', 'Just started (<1 wk)'],
                  ['14', '1–3 weeks'],
                  ['45', '1–2 months'],
                  ['90', '2–4 months'],
                  ['140', '4+ months'],
                  ['', 'Not sure'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val || 'unsure'}
                  type="button"
                  className={`choice-pill ${ageBucket === val ? 'selected' : ''}`}
                  onClick={() => setAgeBucket(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Q3: PILE SIZE, WEATHER & COVER */}
          <div className="card-subtle form-stack" style={{ gap: 10 }}>
            <div className="field-label">3. Pile size, outdoor weather &amp; cover</div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>
                Pile / bin volume (thermal mass)
              </div>
              <div className="choice-grid">
                {(
                  [
                    ['small', 'Small (<0.5 m³)'],
                    ['medium', 'Medium bin'],
                    ['large', 'Large (≥1 m³ / 3×3 ft)'],
                    ['unknown', 'Not sure'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${pileSize === val ? 'selected' : ''}`}
                    onClick={() => setPileSize(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>
                Outdoor weather / climate right now
              </div>
              <div className="choice-grid">
                {(
                  [
                    ['warm', 'Warm / Tropical (>24°C)'],
                    ['mild', 'Mild (12–24°C)'],
                    ['cold', 'Cold / Winter (<10°C)'],
                    ['unknown', 'Not sure'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${ambientWeather === val ? 'selected' : ''}`}
                    onClick={() => setAmbientWeather(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>
                Rain &amp; wind protection
              </div>
              <div className="choice-grid">
                {(
                  [
                    ['covered', 'Covered / Lid / Roof'],
                    ['open_exposed', 'Open to rain & sun'],
                    ['unknown', 'Not sure'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${coverStatus === val ? 'selected' : ''}`}
                    onClick={() => setCoverStatus(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Q4: INTENDED USE */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">4. What will you use this finished compost for?</div>
            <div className="field-hint" style={{ fontSize: '0.79rem' }}>
              Seedling potting mix needs extra curing time; landscaping mulch can be coarser.
            </div>
            <div className="choice-grid">
              {(
                [
                  ['garden', 'Vegetable / garden beds'],
                  ['potting_mix', 'Seedlings / potting mix'],
                  ['landscaping', 'Trees / lawn mulch'],
                  ['farm', 'Farm / crop fields'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${intendedUse === val ? 'selected' : ''}`}
                  onClick={() => setIntendedUse(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* SECTION B: HEAT, MOISTURE & AIRFLOW */}
          <div className="section-eyebrow" style={{ marginTop: 4 }}>
            Part 2 · Temperature, Moisture &amp; Airflow
          </div>

          {/* Q5: TEMPERATURE */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">5. Temperature — how warm is the core?</div>
            <div className="field-hint" style={{ fontSize: '0.79rem' }}>
              Tap how it feels AND enter your thermometer reading if you have one (major accuracy boost!).
            </div>
            <div className="choice-grid">
              {(
                [
                  ['cool', 'Cool'],
                  ['warm', 'Warm'],
                  ['hot', 'Hot / Steaming'],
                  ['unknown', 'Did not check'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${!didNotMeasureTemp && tempDescriptive === val ? 'selected' : ''}`}
                  onClick={() => {
                    setDidNotMeasureTemp(val === 'unknown' && tempValue.trim() === '');
                    setTempDescriptive(val);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid-3" style={{ gap: 8, marginTop: 4 }}>
              <div className="field">
                <label htmlFor="calc-temp">Thermometer (optional)</label>
                <input
                  id="calc-temp"
                  type="number"
                  step="0.1"
                  className="input mono"
                  value={tempValue}
                  onChange={(e) => {
                    setDidNotMeasureTemp(false);
                    setShowThermometer(true);
                    setTempValue(e.target.value);
                  }}
                  placeholder={tempUnit === 'C' ? 'e.g., 58' : 'e.g., 136'}
                />
              </div>
              <div className="field">
                <label htmlFor="calc-temp-unit">Unit</label>
                <select
                  id="calc-temp-unit"
                  className="select"
                  value={tempUnit}
                  onChange={(e) => setTempUnit(e.target.value as TemperatureUnit)}
                >
                  <option value="C">°C</option>
                  <option value="F">°F</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="calc-temp-loc">Spot measured</label>
                <select
                  id="calc-temp-loc"
                  className="select"
                  value={tempLocation}
                  onChange={(e) => setTempLocation(e.target.value as TemperatureLocation)}
                >
                  <option value="center">Center core</option>
                  <option value="edge">Edge</option>
                  <option value="top">Top</option>
                  <option value="bottom">Bottom</option>
                  <option value="multiple_places">Multiple spots</option>
                  <option value="not_sure">Not sure</option>
                  <option value="custom">Custom...</option>
                </select>
              </div>
            </div>
            {errors.temperature_0 && <div className="field-error">{errors.temperature_0}</div>}
            {tempLocation === 'custom' && (
              <input
                className="input"
                value={tempCustomLoc}
                onChange={(e) => setTempCustomLoc(e.target.value)}
                placeholder="Custom spot name..."
                aria-label="Custom location"
              />
            )}
          </div>

          {/* Q6: MOISTURE */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">6. Squeeze test — how moist does a handful feel?</div>
            <div className="field-hint" style={{ fontSize: '0.79rem' }}>
              Ideal compost feels like a damp, wrung-out sponge (holds together without dripping water).
            </div>
            <div className="choice-grid">
              {(
                [
                  ['very_dry', 'Very dry (crumbles)'],
                  ['a_little_dry', 'A little dry'],
                  ['damp', 'Damp (sponge)'],
                  ['a_little_wet', 'A little wet'],
                  ['very_wet', 'Very wet (drips)'],
                  ['not_checked', 'Not checked'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${moistureLevel === val ? 'selected' : ''}`}
                  onClick={() => setMoistureLevel(val)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid-2" style={{ gap: 8, marginTop: 2 }}>
              <div className="field">
                <label htmlFor="calc-moist-pct">Optional moisture meter % (ideal 50–60%)</label>
                <input
                  id="calc-moist-pct"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  className="input mono"
                  value={moistureMeterPercent}
                  onChange={(e) => {
                    setUseMoistureMeter(e.target.value.trim() !== '');
                    setMoistureMeterPercent(e.target.value);
                  }}
                  placeholder="e.g., 55"
                />
              </div>
              <div className="field">
                <label htmlFor="calc-moist-method">Meter method (optional)</label>
                <select
                  id="calc-moist-method"
                  className="select"
                  value={moistureMeterMethod}
                  onChange={(e) => setMoistureMeterMethod(e.target.value as MoistureMeterMethod | '')}
                >
                  <option value="">Not using meter</option>
                  <option value="handheld_probe">Handheld probe</option>
                  <option value="capacitive_sensor">Capacitive sensor</option>
                  <option value="oven_dry">Oven dry test</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </div>

          {/* Q7: SMELL, STRUCTURE & DRAINAGE */}
          <div className="card-subtle form-stack" style={{ gap: 10 }}>
            <div className="field-label">7. Smell, pile structure &amp; drainage</div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>Odor / smell</div>
              <div className="choice-grid">
                {(
                  [
                    ['earthy', 'Earthy (healthy)'],
                    ['no_strong_smell', 'No strong smell'],
                    ['sour', 'Sour / vinegar'],
                    ['rotten', 'Rotten / sulfur'],
                    ['ammonia_like', 'Ammonia-like'],
                    ['not_checked', 'Not checked'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${smell === val ? 'selected' : ''}`}
                    onClick={() => setSmell(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <div className="mini-stat-label" style={{ marginBottom: 5 }}>Airflow structure</div>
                <div className="choice-grid">
                  {(
                    [
                      ['loose', 'Loose & airy'],
                      ['compact', 'Compact / dense'],
                      ['unknown', 'Not sure'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`choice-pill ${structure === val ? 'selected' : ''}`}
                      onClick={() => setStructure(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mini-stat-label" style={{ marginBottom: 5 }}>Extra liquid / leachate</div>
                <div className="choice-grid">
                  {(
                    [
                      ['none', 'No liquid'],
                      ['some_liquid', 'Some liquid'],
                      ['lots_of_liquid', 'Lots of liquid'],
                      ['unknown', 'Not checked'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`choice-pill ${drainage === val ? 'selected' : ''}`}
                      onClick={() => setDrainage(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Q8: TURNING & AERATION */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">8. When was it last turned or mixed?</div>
            <div className="choice-grid">
              {(
                [
                  ['today', 'Today'],
                  ['within_week', 'Within 7 days'],
                  ['over_week_ago', 'Over 7 days ago'],
                  ['never', 'Never turned'],
                  ['not_normally_turned', 'Not normally turned'],
                  ['unknown', 'Not sure'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`choice-pill ${lastTurned === val ? 'selected' : ''}`}
                  onClick={() => setLastTurned(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* SECTION C: MATERIALS, TEXTURE & LIVING BIOLOGY */}
          <div className="section-eyebrow" style={{ marginTop: 4 }}>
            Part 3 · Breakdown, Ingredients &amp; Living Biology
          </div>

          {/* Q9: APPEARANCE & TEXTURE */}
          <div className="card-subtle form-stack" style={{ gap: 8 }}>
            <div className="field-label">9. What does the compost look like right now?</div>
            <div className="choice-grid">
              {(
                [
                  ['mostly_fresh_scraps', 'Mostly fresh scraps'],
                  ['many_original_pieces', 'Many original pieces'],
                  ['some_pieces_remain', 'Partly broken down'],
                  ['dark_and_crumbly', 'Dark & crumbly'],
                  ['compact_or_clumpy', 'Clumpy / matted'],
                  ['', 'Not checked'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val || 'none'}
                  type="button"
                  className={`choice-pill ${appearance === val ? 'selected' : ''}`}
                  onClick={() => setAppearance(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Q10: GREENS & BROWNS BALANCE, PIECE SIZE & FEEDSTOCKS */}
          <div className="card-subtle form-stack" style={{ gap: 10 }}>
            <div className="field-label">10. Carbon:Nitrogen mix, piece size &amp; ingredients</div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>
                Browns (dry carbon) vs. Greens (wet nitrogen) balance — EPA guide: ~2–3× browns
              </div>
              <div className="choice-grid">
                {(
                  [
                    ['too_many_greens', 'Mostly greens (scraps)'],
                    ['equal_1_to_1', 'Half & half (1:1)'],
                    ['balanced_2_to_3', 'Ideal (2–3× browns)'],
                    ['too_many_browns', 'Mostly dry browns'],
                    ['unknown', 'Not sure'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${brownsToGreensRatio === val ? 'selected' : ''}`}
                    onClick={() => setBrownsToGreensRatio(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>
                Particle size (chopped pieces decompose up to ~35% faster!)
              </div>
              <div className="choice-grid">
                {(
                  [
                    ['yes', 'Chopped / shredded small'],
                    ['partially', 'Partly chopped'],
                    ['no', 'Large whole chunks'],
                    ['unknown', 'Not sure'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${largePiecesChopped === val ? 'selected' : ''}`}
                    onClick={() => setLargePiecesChopped(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <div className="mini-stat-label" style={{ marginBottom: 5 }}>Greens added (Nitrogen)</div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {GREENS_LIST.map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`choice-pill ${greensAdded.includes(g) ? 'selected' : ''}`}
                      style={{ minHeight: 34, padding: '4px 10px', width: 'auto', fontSize: '0.79rem' }}
                      onClick={() => toggleList(greensAdded, setGreensAdded, g)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mini-stat-label" style={{ marginBottom: 5 }}>Browns added (Carbon)</div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {BROWNS_LIST.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className={`choice-pill ${brownsAdded.includes(b) ? 'selected' : ''}`}
                      style={{ minHeight: 34, padding: '4px 10px', width: 'auto', fontSize: '0.79rem' }}
                      onClick={() => toggleList(brownsAdded, setBrownsAdded, b)}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Q11: VISIBLE SOIL BIOLOGY & PESTS */}
          <div className="card-subtle form-stack" style={{ gap: 10 }}>
            <div className="field-label">11. Living biology signs &amp; pests noticed</div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>
                Biological clues (select any you see)
              </div>
              <div className="choice-grid">
                {(
                  [
                    ['steam_rising', 'Steam rising'],
                    ['white_fungi', 'White fuzzy fungi'],
                    ['earthworms_present', 'Earthworms present'],
                    ['bsf_larvae', 'Black soldier fly larvae'],
                    ['mold_pockets', 'Dry mold pockets'],
                    ['none_noticed', 'None noticed'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${biologicalSigns.includes(val) ? 'selected' : ''}`}
                    onClick={() => toggleBioSign(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mini-stat-label" style={{ marginBottom: 5 }}>Pests</div>
              <div className="choice-grid">
                {(
                  [
                    ['no_pests', 'No pests'],
                    ['flies', 'Fruit / house flies'],
                    ['rodents', 'Rodents'],
                    ['other', 'Other'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-pill ${pests.includes(val) ? 'selected' : ''}`}
                    onClick={() => togglePest(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* SECTION D: pH & OPTIONAL LAB / SENSOR READINGS */}
          <div className="section-eyebrow" style={{ marginTop: 4 }}>
            Part 4 · pH &amp; Lab / Sensor Measurements (Optional)
          </div>

          {/* Q12: pH + LAB METRICS */}
          <div className="card-subtle form-stack" style={{ gap: 10 }}>
            <div className="field-label">12. pH, C:N ratio, Oxygen % or EC (if tested)</div>
            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label htmlFor="calc-ph-method">pH test kit / method</label>
                <select
                  id="calc-ph-method"
                  className="select"
                  value={phTestMethod}
                  onChange={(e) => setPhTestMethod(e.target.value as PhTestMethod)}
                >
                  <option value="not_tested">Not tested</option>
                  <option value="test_strips">pH test strips</option>
                  <option value="digital_meter">Digital pH meter</option>
                  <option value="liquid_drop_kit">Liquid drop test kit</option>
                  <option value="slurry_meter">Slurry meter</option>
                  <option value="lab_test">Laboratory test</option>
                  <option value="other">Other</option>
                </select>
              </div>
              {phTestMethod !== 'not_tested' && (
                <div className="field">
                  <label htmlFor="calc-ph-val">Numeric pH (0–14)</label>
                  <input
                    id="calc-ph-val"
                    type="number"
                    min="0"
                    max="14"
                    step="0.1"
                    className="input mono"
                    value={phValue}
                    onChange={(e) => setPhValue(e.target.value)}
                    placeholder="e.g., 6.8"
                  />
                  {errors.phValue && <div className="field-error">{errors.phValue}</div>}
                </div>
              )}
            </div>
            {phTestMethod !== 'not_tested' && (
              <div className="grid-2" style={{ gap: 8 }}>
                <input
                  className="input"
                  value={phKitName}
                  onChange={(e) => setPhKitName(e.target.value)}
                  placeholder="Kit brand / model (optional)"
                  aria-label="pH kit brand or model"
                />
                <input
                  className="input"
                  value={phKitColorLabel}
                  onChange={(e) => setPhKitColorLabel(e.target.value)}
                  placeholder="Strip color or printed label"
                  aria-label="pH strip color or printed label"
                />
              </div>
            )}

            <div className="grid-3" style={{ gap: 8 }}>
              <div className="field">
                <label htmlFor="calc-cn">C:N ratio (ideal 25–35)</label>
                <input
                  id="calc-cn"
                  type="number"
                  min="1"
                  max="200"
                  step="1"
                  className="input mono"
                  value={cnRatio}
                  onChange={(e) => setCnRatio(e.target.value)}
                  placeholder="e.g., 30"
                />
              </div>
              <div className="field">
                <label htmlFor="calc-o2">Oxygen % (ideal &gt;10%)</label>
                <input
                  id="calc-o2"
                  type="number"
                  min="0"
                  max="25"
                  step="0.5"
                  className="input mono"
                  value={oxygenPercent}
                  onChange={(e) => setOxygenPercent(e.target.value)}
                  placeholder="e.g., 14"
                />
              </div>
              <div className="field">
                <label htmlFor="calc-ec">EC salinity (mS/cm)</label>
                <input
                  id="calc-ec"
                  type="number"
                  min="0"
                  max="25"
                  step="0.1"
                  className="input mono"
                  value={ecMsCm}
                  onChange={(e) => setEcMsCm(e.target.value)}
                  placeholder="e.g., 2.2"
                />
              </div>
            </div>

            {editablePiles.length > 0 && (
              <div className="field">
                <label htmlFor="calc-batch">Link to saved compost log (optional)</label>
                <select
                  id="calc-batch"
                  className="select"
                  value={selectedPileId}
                  onChange={(e) => handleSelectBatch(e.target.value)}
                >
                  <option value="">Standalone quick check</option>
                  {editablePiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.siteName} ({methodLabel(p.method)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <textarea
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional observation notes..."
              aria-label="Check notes"
            />
          </div>

          {Object.keys(errors).length > 0 && (
            <div className="callout callout-caution" role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{Object.values(errors)[0]}</span>
            </div>
          )}

          {/* BIG PRIMARY CALCULATE BUTTON */}
          <button
            type="button"
            onClick={() => runCalculation()}
            className="btn btn-primary"
            style={{ width: '100%', minHeight: 56, fontSize: '1.08rem' }}
            disabled={calculating}
          >
            <Calculator size={20} />{' '}
            {calculating
              ? 'Analyzing Compost Science...'
              : `Calculate Precise Result (${answeredCount}/12 answered)`}
          </button>
        </form>

        {/* RIGHT COLUMN: SUPER CLEAN 3-SECOND RESULT CARD */}
        <div className="form-stack" style={{ gap: 16 }}>
          {!result ? (
            <section className="card empty-state" style={{ padding: '48px 28px' }}>
              <Sparkles size={38} color="#155334" />
              <h2 style={{ margin: 0, fontSize: '1.3rem' }}>Your answer appears here</h2>
              <p className="field-hint" style={{ margin: 0, maxWidth: 360 }}>
                Tap your answers on the left and press <strong>Calculate Result</strong> — or tap
                below to see an instant example.
              </p>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => tryExample('hot_healthy')}
                disabled={calculating}
              >
                <Play size={16} /> Show Me an Example
              </button>
            </section>
          ) : (
            <section className="estimate-panel" aria-labelledby="calc-res-heading">
              {inputsChangedSinceCalc && (
                <div
                  className="callout callout-warn row-between"
                  role="status"
                  style={{ padding: '8px 12px', gap: 10 }}
                >
                  <span style={{ fontSize: '0.83rem', fontWeight: 700 }}>
                    You changed answers — refresh to see the new estimate.
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => runCalculation()}
                    disabled={calculating}
                    style={{ minHeight: 32, padding: '4px 12px', flexShrink: 0 }}
                  >
                    Refresh Result
                  </button>
                </div>
              )}
              {/* 1. AT-A-GLANCE STAGE + READINESS + TIME LEFT */}
              <div className="row-between">
                <span className="section-eyebrow">
                  Your Result · {methodLabel(result.pile.method)}
                </span>
                <span className="pill pill-neutral">
                  Confidence: {result.assessment.confidence.toUpperCase()}
                </span>
              </div>

              <div className="stage-hero-box" style={{ justifyContent: 'space-between', gap: 16 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="mini-stat-label">Compost Stage</div>
                  <h2 id="calc-res-heading" style={{ margin: '2px 0 4px', fontSize: '1.42rem' }}>
                    {result.assessment.stageLabel}
                  </h2>
                  <div className="field-hint" style={{ fontSize: '0.82rem' }}>
                    {result.analysis.simple.healthLabel}
                  </div>
                </div>

                {/* Clean Circular Readiness Ring */}
                <div style={{ textAlign: 'center', flexShrink: 0 }}>
                  <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
                    <circle cx="38" cy="38" r="30" fill="none" stroke="#e2ebe3" strokeWidth="7" />
                    <circle
                      cx="38"
                      cy="38"
                      r="30"
                      fill="none"
                      stroke="#155334"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 30}
                      strokeDashoffset={
                        2 *
                        Math.PI *
                        30 *
                        (1 - (result.analysis.readiness.percentage ?? 0) / 100)
                      }
                      transform="rotate(-90 38 38)"
                    />
                    <text
                      x="38"
                      y="43"
                      textAnchor="middle"
                      fontSize={result.analysis.readiness.percentage == null ? '13' : '16'}
                      fontWeight="800"
                      fill="#0f2418"
                      fontFamily="var(--font-mono)"
                    >
                      {result.analysis.readiness.percentage == null
                        ? '—'
                        : `${result.analysis.readiness.percentage}%`}
                    </text>
                  </svg>
                  <div className="mini-stat-label" style={{ marginTop: -2 }}>
                    Readiness
                  </div>
                </div>
              </div>

              {/* BIG PROMINENT DAYS TO GET READY CARD WITH TRANSPARENT FACTORS */}
              <div className="days-ready-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }} aria-label="Estimated days to get ready">
                <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap', alignItems: 'center' }}>
                  <div className="days-ready-icon" aria-hidden="true">
                    <Clock size={24} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="section-eyebrow" style={{ color: '#8a4309', marginBottom: 2 }}>
                      Estimated Days to Get Ready
                    </div>
                    <div className="row-wrap" style={{ gap: 10, alignItems: 'baseline' }}>
                      <div className="days-ready-value">
                        {result.analysis.simple.estimatedDaysRemainingRange
                          ? `Approx. ${result.analysis.simple.estimatedDaysRemainingRange}`
                          : 'Not enough info yet'}
                      </div>
                      {result.analysis.simple.estimatedReadyDateRange && (
                        <span className="pill pill-attention mono" style={{ fontSize: '0.78rem' }}>
                          Target: {result.analysis.simple.estimatedReadyDateRange}
                        </span>
                      )}
                    </div>
                    {result.analysis.simple.activeDaysRange && result.analysis.simple.curingDaysRange && (
                      <div className="field-hint mono" style={{ fontSize: '0.77rem', color: '#6b4719', marginTop: 3 }}>
                        Phase split: {result.analysis.simple.activeDaysRange} + {result.analysis.simple.curingDaysRange}
                      </div>
                    )}
                  </div>
                </div>

                {result.analysis.simple.daysCalculationBreakdown.length > 0 && (
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {result.analysis.simple.daysCalculationBreakdown.map((item) => (
                      <span
                        key={item.factor}
                        title={item.note}
                        className={`pill ${
                          item.effect === 'faster'
                            ? 'pill-possibly_ready'
                            : item.effect === 'slower'
                              ? 'pill-caution'
                              : 'pill-neutral'
                        }`}
                        style={{ fontSize: '0.74rem' }}
                      >
                        {item.factor}: {item.impact}
                      </span>
                    ))}
                  </div>
                )}

                {result.analysis.simple.speedUpTip && (
                  <div
                    style={{
                      background: 'rgba(255,255,255,0.78)',
                      border: '1px solid #a3d4b1',
                      borderRadius: 12,
                      padding: '8px 12px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      color: '#144d2f',
                    }}
                  >
                    {result.analysis.simple.speedUpTip}
                  </div>
                )}

                <div className="field-hint" style={{ fontSize: '0.79rem', color: '#6b4719' }}>
                  {result.analysis.simple.estimatedCompletionNote}
                </div>
              </div>

              {/* LIVE VISUAL GAUGES (TEMPERATURE & MOISTURE) */}
              <div className="gauge-row">
                <TemperatureArcGauge
                  reading={result.previewCheck.temperatureReadings?.[0] || null}
                  descriptive={result.previewCheck.temperatureDescriptive || 'unknown'}
                  method={result.pile.method}
                />
                <MoistureArcGauge
                  level={result.previewCheck.moistureLevel || 'not_checked'}
                  meterPercent={result.previewCheck.moistureMeterPercent}
                />
              </div>

              {/* VISUAL BREAKDOWN BAR GRAPH (READINESS + ACTIVE/CURING TIMELINE) */}
              {result.analysis.simple.estimatedDaysMin != null &&
                result.analysis.simple.estimatedDaysMax != null && (
                  <div className="card-subtle form-stack" style={{ gap: 8 }}>
                    <div className="row-between">
                      <span className="mini-stat-label">Visual Timeline Forecast</span>
                      <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--brand)' }}>
                        {result.analysis.readiness.percentage ?? 0}% done ·{' '}
                        {result.analysis.simple.estimatedDaysRemainingRange} left
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 420 56"
                      style={{ width: '100%', height: 'auto', display: 'block' }}
                      role="img"
                      aria-label={`Timeline forecast: ${result.analysis.readiness.percentage ?? 0}% ready, ${result.analysis.simple.estimatedDaysRemainingRange} remaining`}
                    >
                      {(() => {
                        const readyPct = Math.max(8, Math.min(95, result.analysis.readiness.percentage ?? 15));
                        const remPct = 100 - readyPct;
                        const activeRatio =
                          result.analysis.simple.activeDaysRange === 'Active phase done' ? 0 : 0.58;
                        const activeW = Math.round((remPct * activeRatio / 100) * 400);
                        const readyW = Math.round((readyPct / 100) * 400);
                        const curingW = Math.max(0, 400 - readyW - activeW);
                        return (
                          <>
                            <rect x="10" y="10" width="400" height="20" rx="10" fill="#e5ece7" />
                            <rect x="10" y="10" width={readyW} height="20" rx="10" fill="#155334" />
                            {activeW > 0 && (
                              <rect x={10 + readyW} y="10" width={activeW} height="20" fill="#d97724" />
                            )}
                            {curingW > 0 && (
                              <rect
                                x={10 + readyW + activeW}
                                y="10"
                                width={curingW}
                                height="20"
                                rx="6"
                                fill="#2b82a8"
                              />
                            )}
                            <circle cx="16" cy="46" r="4.5" fill="#155334" />
                            <text x="25" y="50" fontSize="11" fontWeight="700" fill="#0f2418">
                              Completed ({result.analysis.readiness.percentage ?? 0}%)
                            </text>
                            <circle cx="152" cy="46" r="4.5" fill="#d97724" />
                            <text x="161" y="50" fontSize="11" fontWeight="700" fill="#0f2418">
                              {result.analysis.simple.activeDaysRange || 'Active'}
                            </text>
                            <circle cx="292" cy="46" r="4.5" fill="#2b82a8" />
                            <text x="301" y="50" fontSize="11" fontWeight="700" fill="#0f2418">
                              {result.analysis.simple.curingDaysRange || 'Curing'}
                            </text>
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                )}

              {/* 2. ONE CRYSTAL-CLEAR NEXT ACTION */}
              <div className="next-step-card">
                <ArrowRightCircle size={24} color="#155334" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="section-eyebrow" style={{ color: '#14492e', marginBottom: 3 }}>
                    Do This Next
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '1.02rem', color: '#0f2418' }}>
                    {result.assessment.mainNextStep}
                  </div>
                </div>
              </div>

              {/* 3. SIMPLE 1-WORD STATUS BADGES (NO WALLS OF TEXT!) */}
              <div className="result-glance-pills">
                {result.analysis.simple.qualitySigns.slice(0, 4).map((sign) => (
                  <div key={sign.label} className="simple-indicator-row" style={{ padding: '9px 12px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div className="mini-stat-label">{sign.label}</div>
                      <div
                        className="mono"
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {sign.reading}
                      </div>
                    </div>
                    <span
                      className={`pill ${
                        sign.tone === 'good'
                          ? 'pill-possibly_ready'
                          : sign.tone === 'caution'
                            ? 'pill-caution'
                            : sign.tone === 'warn'
                              ? 'pill-attention'
                              : 'pill-neutral'
                      }`}
                    >
                      {sign.verdict}
                    </span>
                  </div>
                ))}
              </div>

              {result.assessment.conflicts.length > 0 && (
                <div className="callout callout-caution" role="alert" style={{ padding: '10px 12px' }}>
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: '0.85rem' }}>
                    <strong>Mixed signs:</strong> {result.assessment.conflicts[0]}
                  </div>
                </div>
              )}

              {/* 4. DIRECT DOWNLOAD PDF & SAVE TO REPORTS BUTTONS */}
              <div className="grid-2" style={{ gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                >
                  <Download size={17} />
                  {downloadingPdf ? 'Creating PDF...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={handleSaveToBatch}
                  disabled={saving}
                >
                  <Save size={17} />
                  {saving ? 'Saving...' : 'Save to Reports'}
                </button>
              </div>

              <div
                className="callout callout-disclaimer"
                style={{ padding: '7px 11px', alignItems: 'center' }}
              >
                <ShieldAlert size={14} style={{ flexShrink: 0 }} />
                <span>
                  <strong>{result.assessment.disclaimer}</strong>
                </span>
              </div>

              {/* 5. COLLAPSIBLE FULL REASONS, ENTERED READINGS & SOURCES (1 CLICK AWAY!) */}
              <div className="clean-accordion">
                <button
                  type="button"
                  className="clean-accordion-trigger"
                  onClick={() => setShowFullDetails((v) => !v)}
                  aria-expanded={showFullDetails}
                >
                  <span>Why this result? (Full readings, details &amp; sources)</span>
                  {showFullDetails ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </button>

                {showFullDetails && (
                  <div className="clean-accordion-body" style={{ gap: 12 }}>
                    <div className="card-subtle" style={{ fontSize: '0.84rem' }}>
                      <strong>Your exact entered readings:</strong>{' '}
                      {result.previewCheck.temperatureReadings.length > 0
                        ? result.previewCheck.temperatureReadings.map(formatTempExact).join(', ')
                        : result.previewCheck.temperatureDescriptive !== 'unknown'
                          ? `Feels ${result.previewCheck.temperatureDescriptive}`
                          : 'No temp'}{' '}
                      · Moisture: {MOISTURE_LABELS[result.previewCheck.moistureLevel]} · Smell:{' '}
                      {SMELL_LABELS[result.previewCheck.smell]}
                      {result.previewCheck.phTestMethod !== 'not_tested'
                        ? ` · pH ${result.previewCheck.phValue ?? result.previewCheck.phKitColorLabel ?? PH_METHOD_LABELS[result.previewCheck.phTestMethod]}`
                        : ''}
                      {result.historyChecksIncluded > 0 && (
                        <div className="field-hint" style={{ marginTop: 4, fontSize: '0.78rem' }}>
                          <Info size={12} style={{ display: 'inline', marginRight: 4 }} />
                          Includes {result.historyChecksIncluded} previous check(s) on this pile.
                        </div>
                      )}
                    </div>

                    <div style={{ fontSize: '0.85rem' }}>
                      <strong>Summary:</strong> {result.assessment.summary}
                    </div>
                    <div className="field-hint" style={{ fontSize: '0.82rem' }}>
                      {result.analysis.simple.estimatedCompletionNote}{' '}
                      {result.analysis.simple.intendedUseGuidance}
                    </div>

                    {result.analysis.simple.qualitySigns.map((sign) => (
                      <div key={sign.label} style={{ fontSize: '0.82rem' }}>
                        <strong>{sign.label} ({sign.reading}):</strong> {sign.reason}
                      </div>
                    ))}

                    {result.assessment.guidanceApplied.map((g) => (
                      <div key={g.ruleId} className="citation-box" style={{ fontSize: '0.79rem' }}>
                        <strong>{g.title}</strong>{' '}
                        {g.rangeLabel ? <span className="mono">({g.rangeLabel})</span> : null} ·{' '}
                        <a href={g.sourceUrl} target="_blank" rel="noreferrer">
                          {g.sourceTitle} ({g.sourceDate}){' '}
                          <ExternalLink size={11} style={{ display: 'inline' }} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
