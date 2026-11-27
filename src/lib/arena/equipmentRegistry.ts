import type { EquipmentCatalogEntry } from './types';

export const EQUIPMENT_REGISTRY: EquipmentCatalogEntry[] = [
  {
    id: 'distillation',
    slug: 'distillation',
    tag: 'T-101',
    name: 'Sieve-Tray Distillation Column',
    shortTitle: 'Distillation Column',
    status: 'live',
    statusLabel: 'LIVE · V1',
    versionLabel: 'V1.0',
    systemSummary: 'Benzene–Toluene · 14 stages',
    physicsSummary: 'Peng–Robinson EOS & McCabe–Thiele staged solver',
    autopsySummary: '4 live process upsets + 8 interactive mastery challenges',
    href: '/lab/distillation',
    availableInLab: true,
  },
  {
    id: 'heat-exchanger',
    slug: 'heat-exchanger',
    tag: 'E-100',
    name: 'Shell & Tube Heat Exchanger',
    shortTitle: 'Shell & Tube Exchanger',
    status: 'next',
    statusLabel: 'UP NEXT · V2',
    versionLabel: 'V2',
    systemSummary: 'TEMA-AES · Copper Bundle & 6 Baffles',
    physicsSummary: 'LMTD & ε-NTU rating solver with shell/tube pressure drop',
    autopsySummary: 'Tube fouling, baffle bypass, plugged tubes & flow-reversal upsets',
    href: '/lab/heat-exchanger',
    availableInLab: false,
  },
  {
    id: 'vr-bay',
    slug: 'vr-bay',
    tag: 'XR-BAY',
    name: 'Reactors & WebXR Spatial Bay',
    shortTitle: 'WebXR Spatial Lab',
    status: 'roadmap',
    statusLabel: 'ROADMAP',
    versionLabel: 'V3+',
    systemSummary: 'CSTR / Flash Drum + WebXR Headset Mode',
    physicsSummary: 'Shared React Three Fiber 1:1 metric rigs with voice-first Gibbs in VR',
    autopsySummary: 'Walk-up spatial teardown and live fault rescue inside headsets',
    href: '/lab/vr-bay',
    availableInLab: false,
  },
];

export function getEquipmentBySlug(slug: string): EquipmentCatalogEntry | undefined {
  return EQUIPMENT_REGISTRY.find((entry) => entry.slug === slug);
}
