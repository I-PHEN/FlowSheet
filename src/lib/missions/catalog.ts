/**
 * Missions per lab. Every prediction's correct answer was checked against the solver from the
 * design point (scripts/validate-missions.ts re-checks them).
 */
import type { CstrInput, CstrResult } from '@/lib/cstr/schema';
import type { DistillationInput, DistillationResult } from '@/lib/distillation/schema';
import type { HeatExchangerInput, HeatExchangerResult } from '@/lib/heatExchanger/schema';
import type { MissionDef } from './types';

export const DISTILLATION_MISSIONS: Array<MissionDef<DistillationInput, DistillationResult>> = [
  {
    id: 't101-trays',
    title: 'Add trays',
    goal: 'See what extra stages buy you.',
    predict: {
      question: 'You add six trays (14 to 20 stages) and keep the same reflux. What happens to distillate purity?',
      options: [
        { id: 'a', label: 'It rises, for about the same steam' },
        { id: 'b', label: 'It rises, but the reboiler needs much more steam' },
        { id: 'c', label: 'Nothing: only reflux sets purity' },
      ],
      correct: 'a',
    },
    run: {
      instruction: 'Move Stages to 20.',
      target: { stages: 20 },
      isDone: (i) => i.stages >= 20,
    },
    metrics: [
      { key: 'xD', label: 'Distillate purity', unit: '%', digits: 1, read: (r) => r.xD * 100 },
      { key: 'xB', label: 'Benzene left in bottoms', unit: '%', digits: 2, read: (r) => r.xB * 100 },
      { key: 'Qr', label: 'Reboiler duty', unit: 'MW', digits: 2, read: (r) => r.QrMW },
    ],
    probeHint: 'Drop a pin on the top tray and one on the bottom tray to see the spread widen.',
    explain:
      'Each tray is one more equilibrium step, so the same liquid and vapour traffic does more separating. The reboiler duty barely moves because the reflux, and with it the vapour rate, is unchanged.',
    takeaway: 'More trays buy purity with steel instead of steam.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ stages: 20 });
      return b.xD > a.xD && Math.abs(b.QrMW - a.QrMW) / a.QrMW < 0.05;
    },
  },
  {
    id: 't101-reflux',
    title: 'Push the reflux',
    goal: 'Find where more reflux stops helping.',
    predict: {
      question: 'You double the reflux ratio from 2.5 to 5. What happens to distillate purity?',
      options: [
        { id: 'a', label: 'It keeps rising' },
        { id: 'b', label: 'It rises, then falls as the trays flood' },
        { id: 'c', label: 'It falls straight away' },
      ],
      correct: 'b',
    },
    run: {
      instruction: 'Raise Reflux ratio to 5 and watch purity and flooding as you drag.',
      target: { refluxRatio: 5 },
      isDone: (i) => i.refluxRatio >= 4.9,
    },
    metrics: [
      { key: 'xD', label: 'Distillate purity', unit: '%', digits: 1, read: (r) => r.xD * 100 },
      { key: 'flood', label: 'Flooding', unit: '%', digits: 0, read: (r) => r.hydraulics.maxJetFloodFrac * 100 },
      { key: 'Qr', label: 'Reboiler duty', unit: 'MW', digits: 2, read: (r) => r.QrMW },
    ],
    explain:
      'More reflux puts more liquid and vapour on every tray. At first that sharpens the split, but the vapour rate keeps climbing until the trays approach flooding: liquid is carried up with the vapour, tray efficiency collapses, and purity falls even though you are paying for far more steam.',
    takeaway: 'Reflux buys purity only until the column runs out of hydraulic room.',
    verify: (solve) => {
      const a = solve({});
      const mid = solve({ refluxRatio: 3.5 });
      const b = solve({ refluxRatio: 5 });
      return mid.xD > a.xD && b.xD < mid.xD && b.hydraulics.maxJetFloodFrac > 0.85;
    },
  },
  {
    id: 't101-split',
    title: 'Take too much product',
    goal: 'See the mass balance limit.',
    predict: {
      question: 'The feed is 45% benzene. You raise the distillate split D/F from 0.455 to 0.60. What happens at the top?',
      options: [
        { id: 'a', label: 'Purer distillate, since more leaves the top' },
        { id: 'b', label: 'Purity drops: there is not enough benzene to fill it' },
        { id: 'c', label: 'Nothing at the top; only the bottoms change' },
      ],
      correct: 'b',
    },
    run: {
      instruction: 'Raise Distillate split to 0.60.',
      target: { distillateFrac: 0.6 },
      isDone: (i) => i.distillateFrac >= 0.59,
    },
    metrics: [
      { key: 'xD', label: 'Distillate purity', unit: '%', digits: 1, read: (r) => r.xD * 100 },
      { key: 'xB', label: 'Benzene left in bottoms', unit: '%', digits: 2, read: (r) => r.xB * 100 },
      { key: 'D', label: 'Distillate flow', unit: 'kmol/h', digits: 0, read: (r) => r.D },
    ],
    explain:
      'With 45% benzene in the feed, taking 60% of the feed overhead means at least a quarter of the distillate must be toluene, whatever the trays do. The bottoms get very clean because nearly all the benzene now leaves overhead.',
    takeaway: 'The mass balance sets the split first; trays and reflux cannot beat it.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ distillateFrac: 0.6 });
      return b.xD < a.xD && b.xD <= 0.45 / 0.6 + 1e-6 && b.xB < a.xB;
    },
  },
];

export const HX_MISSIONS: Array<MissionDef<HeatExchangerInput, HeatExchangerResult>> = [
  {
    id: 'e100-fouling',
    title: 'Let it foul',
    goal: 'See what scale on the tubes costs you.',
    predict: {
      question: 'Scale builds up and the fouling factor rises from 1.5 to 8 (×10⁻⁴ m²·K/W). What happens to the hot toluene outlet?',
      options: [
        { id: 'a', label: 'It leaves hotter: less heat is removed' },
        { id: 'b', label: 'It leaves cooler: scale insulates the shell' },
        { id: 'c', label: 'No change: the flows are the same' },
      ],
      correct: 'a',
    },
    run: {
      instruction: 'Raise Fouling factor to 8.',
      target: { foulingFactor: 0.0008 },
      isDone: (i) => i.foulingFactor >= 0.00078,
    },
    metrics: [
      { key: 'Tho', label: 'Hot outlet', unit: '°C', digits: 1, read: (r) => r.tHotOutC },
      { key: 'U', label: 'Overall U', unit: 'W/m²·K', digits: 0, read: (r) => r.uOverallWm2K },
      { key: 'Q', label: 'Heat removed', unit: 'MW', digits: 2, read: (r) => r.dutyMW },
    ],
    explain:
      'Fouling adds a thermal resistance in series with the two films and the tube wall, so the overall U drops. Same area and similar driving force with a lower U means less heat removed, and the toluene leaves hotter.',
    takeaway: 'Fouling quietly eats U; plants clean exchangers to win the duty back.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ foulingFactor: 0.0008 });
      return b.tHotOutC > a.tHotOutC && b.uOverallWm2K < a.uOverallWm2K;
    },
  },
  {
    id: 'e100-cocurrent',
    title: 'Flip to co-current',
    goal: 'Compare the two flow arrangements.',
    predict: {
      question: 'You send the water the same way as the toluene (co-current). The hot outlet…',
      options: [
        { id: 'a', label: 'Gets cooler' },
        { id: 'b', label: 'Gets hotter' },
        { id: 'c', label: 'Stays the same' },
      ],
      correct: 'b',
    },
    run: {
      instruction: 'Switch Flow arrangement to Co-current.',
      target: { flowArrangement: 'co-current' },
      isDone: (i) => i.flowArrangement === 'co-current',
    },
    metrics: [
      { key: 'Tho', label: 'Hot outlet', unit: '°C', digits: 1, read: (r) => r.tHotOutC },
      { key: 'Tco', label: 'Water outlet', unit: '°C', digits: 1, read: (r) => r.tColdOutC },
      { key: 'Q', label: 'Heat removed', unit: 'MW', digits: 2, read: (r) => r.dutyMW },
    ],
    probeHint: 'Drop a pin near each end of the shell to see the driving ΔT collapse at the far end.',
    explain:
      'In co-current flow the hottest toluene meets the coldest water, so the temperature difference is large at the inlet and shrinks along the shell; the toluene can never leave colder than the water does. Counter-current keeps a useful difference all the way along.',
    takeaway: 'Counter-current gets more heat out of the same area.',
    verify: (solve) => solve({ flowArrangement: 'co-current' }).tHotOutC > solve({}).tHotOutC,
  },
  {
    id: 'e100-baffles',
    title: 'Pull out baffles',
    goal: 'See the heat transfer and pressure drop trade-off.',
    predict: {
      question: 'You cut the baffles from 10 to 4. What happens?',
      options: [
        { id: 'a', label: 'Less heat removed, lower pressure drop' },
        { id: 'b', label: 'More heat removed, lower pressure drop' },
        { id: 'c', label: 'Less heat removed, higher pressure drop' },
      ],
      correct: 'a',
    },
    run: {
      instruction: 'Lower Segmental baffles to 4.',
      target: { baffleCount: 4 },
      isDone: (i) => i.baffleCount <= 4,
    },
    metrics: [
      { key: 'U', label: 'Overall U', unit: 'W/m²·K', digits: 0, read: (r) => r.uOverallWm2K },
      { key: 'Tho', label: 'Hot outlet', unit: '°C', digits: 1, read: (r) => r.tHotOutC },
      { key: 'dP', label: 'Shell pressure drop', unit: 'kPa', digits: 1, read: (r) => r.bellDelaware.deltaPShellKPa },
    ],
    explain:
      'Baffles force the shell-side fluid back and forth across the tubes at higher velocity. With fewer baffles the flow is slower and more parallel to the tubes, so the shell-side film coefficient and U fall, and so does the pressure drop the pump must supply.',
    takeaway: 'Baffles trade pumping power for heat transfer.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ baffleCount: 4 });
      return b.dutyMW < a.dutyMW && b.bellDelaware.deltaPShellKPa < a.bellDelaware.deltaPShellKPa;
    },
  },
];

export const CSTR_MISSIONS: Array<MissionDef<CstrInput, CstrResult>> = [
  {
    id: 'r100-coolant',
    title: 'Turn down the cooling',
    goal: 'See how an exothermic reactor answers.',
    predict: {
      question: 'You cut the coolant from 7 to 2 kg/s. What happens?',
      options: [
        { id: 'a', label: 'It runs hotter and conversion rises' },
        { id: 'b', label: 'It runs hotter but conversion falls' },
        { id: 'c', label: 'It runs cooler' },
      ],
      correct: 'a',
    },
    run: {
      instruction: 'Lower Coolant flow to 2 kg/s.',
      target: { coolantFlowKgS: 2 },
      isDone: (i) => i.coolantFlowKgS <= 2.1,
    },
    metrics: [
      { key: 'T', label: 'Reactor temperature', unit: '°C', digits: 1, read: (r) => r.tempC },
      { key: 'X', label: 'Conversion', unit: '%', digits: 1, read: (r) => r.conversion * 100 },
      { key: 'Qj', label: 'Jacket heat removal', unit: 'kW', digits: 0, read: (r) => r.qJacketKW },
    ],
    explain:
      'Less coolant removes less heat, so the liquid warms until removal matches generation again. Warmer liquid reacts faster, so conversion rises too. Cut the coolant much further and the same feedback is what lets a reactor run away.',
    takeaway: 'In an exothermic reactor, cooling sets the temperature and temperature sets the rate.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ coolantFlowKgS: 2 });
      return b.tempC > a.tempC && b.conversion > a.conversion;
    },
  },
  {
    id: 'r100-mixing',
    title: 'Slow the agitator',
    goal: 'See what "well mixed" really means.',
    predict: {
      question: 'You slow the agitator from 120 to 15 rpm. A probe near the wall and one near the shaft will read…',
      options: [
        { id: 'a', label: 'The same: it is still a CSTR' },
        { id: 'b', label: 'Different: the wall zone runs hotter' },
        { id: 'c', label: 'Different: the shaft zone runs hotter' },
      ],
      correct: 'b',
    },
    run: {
      instruction: 'Lower Agitator speed to 15 rpm, then probe the liquid near the wall and near the shaft.',
      target: { agitatorRpm: 15 },
      isDone: (i) => i.agitatorRpm <= 16,
    },
    metrics: [
      { key: 'hot', label: 'Wall hot spot', unit: '°C', digits: 1, read: (r) => r.mixing.hotspotDeltaC },
      { key: 'tb', label: 'Blend time', unit: 's', digits: 0, read: (r) => r.mixing.blendTime95Sec },
      { key: 'Qj', label: 'Jacket heat removal', unit: 'kW', digits: 0, read: (r) => r.qJacketKW },
    ],
    probeHint: 'Use Probe: one pin near the wall, one near the shaft.',
    explain:
      'A CSTR is only uniform when it blends much faster than liquid flows through it. At 15 rpm the blend time stretches, the film on the vessel wall thickens so the jacket removes less heat, and a hot zone opens near the wall.',
    takeaway: '"Well mixed" is an operating condition the agitator has to earn.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ agitatorRpm: 15 });
      return a.mixing.hotspotDeltaC < 0.3 && b.mixing.hotspotDeltaC > 3;
    },
  },
  {
    id: 'r100-feed',
    title: 'Push more feed',
    goal: 'See why a hot reactor breaks the textbook rule.',
    predict: {
      question: 'You raise the feed from 4 to 7 L/s, cutting residence time by about 40%. Conversion…',
      options: [
        { id: 'a', label: 'Falls: less time in the tank' },
        { id: 'b', label: 'Rises: the reactor runs hotter and faster' },
        { id: 'c', label: 'Stays the same' },
      ],
      correct: 'b',
    },
    run: {
      instruction: 'Raise Feed flow to 7 L/s.',
      target: { feedFlowM3s: 0.007 },
      isDone: (i) => i.feedFlowM3s >= 0.0069,
    },
    metrics: [
      { key: 'tau', label: 'Residence time', unit: 'min', digits: 1, read: (r) => r.residenceTimeSec / 60 },
      { key: 'T', label: 'Reactor temperature', unit: '°C', digits: 1, read: (r) => r.tempC },
      { key: 'X', label: 'Conversion', unit: '%', digits: 1, read: (r) => r.conversion * 100 },
    ],
    explain:
      'For a reactor held at constant temperature, less residence time means lower conversion. This one is exothermic with a fixed jacket: more feed releases more heat, the liquid runs hotter, and the faster rate more than makes up for the shorter stay.',
    takeaway: 'In a non-isothermal reactor, the energy balance can overturn the residence-time rule.',
    verify: (solve) => {
      const a = solve({});
      const b = solve({ feedFlowM3s: 0.007 });
      return b.residenceTimeSec < a.residenceTimeSec && b.conversion > a.conversion && b.tempC > a.tempC;
    },
  },
];
