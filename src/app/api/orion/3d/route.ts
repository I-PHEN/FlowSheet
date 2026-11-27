/**
 * POST /api/orion/3d — live embodied AI director for the 3D equipment stage.
 *
 * Streams no HTML/chat bloat; returns structured multi-beat choreography
 * (spoken captions + textbook equations + camera/cutaway/colormap/slider
 * directives) strictly grounded in live column/exchanger physics and Turton
 * utility estimates.
 *
 * Provider chain: Gemini Flash (GOOGLE_API_KEY) -> ZaiLlm -> deterministic fallback.
 */

import { chatJson, createSmartLlm } from '@/lib/agent/llm';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import {
  buildDeterministicOrion3d,
  computeDistillEconomics,
  sanitizeOrion3dBeats,
  tryFastLocalCommand,
  type Orion3dRequest,
} from '@/lib/three/orion3d';

export const runtime = 'nodejs';
export const maxDuration = 30;

function buildOrion3dPrompt(req: Orion3dRequest): string {
  const historyLines = (req.history ?? [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Orion'}: ${m.text}`)
    .join('\n');

  if (req.modelId === 'shell-and-tube') {
    return [
      'You are Orion, an experienced, warm British chemical engineering professor standing beside an interactive 3D TEMA-AES Shell-and-Tube Heat Exchanger.',
      'Explain clearly to an undergraduate student using plain spoken sentences (NO markdown asterisks, backticks, or bullet symbols).',
      `Unit in focus: ${req.unitTag ?? 'E-100'} (${req.unitName ?? 'Shell-and-Tube Heat Exchanger'})`,
      `Current cutaway mode: ${req.liveState?.shellMode ?? 'cutaway'}`,
      req.clickedPart ? `Student just clicked 3D part: "${req.clickedPart}"` : '',
      historyLines ? `Recent conversation:\n${historyLines}` : '',
      `Student question/request: "${req.prompt}"`,
      '',
      'Return STRICT JSON ONLY with 1 to 3 choreography beats:',
      '{',
      '  "beats": [',
      '    {',
      '      "id": "short-id",',
      '      "title": "3-6 word header",',
      '      "spoken": "1-2 crisp spoken sentences (max 280 chars, no markdown)",',
      '      "equation": { "title": "optional equation label", "formula": "e.g. Q = U * A * dT_lm", "note": "optional 1-line insight" },',
      '      "actions": {',
      '        "cameraPreset": "overview | bundle | baffles | channel",',
      '        "shellMode": "assembled | cutaway | glass",',
      '        "highlightPart": "bundle | baffles | bonnet | nozzles | null"',
      '      }',
      '    }',
      '  ]',
      '}',
      'Rules: match cameraPreset & highlightPart to what you are explaining. Omit "equation" if unnecessary.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const d = req.liveState?.distill;
  const econ = d ? computeDistillEconomics(d) : null;
  const topC = d && d.stageT.length > 0 ? (d.stageT[0] - 273.15).toFixed(1) : '89.1';
  const botC = d && d.stageT.length > 0 ? (d.stageT[d.stageT.length - 1] - 273.15).toFixed(1) : '120.9';

  const liveSummary = d
    ? [
        `Stages N=${d.stages} (6..20), Feed tray=${d.feedStage} (2..${d.stages - 1}), Heater T=${(d.heaterTC ?? 103).toFixed(0)}C (25..160), Feed benzene=${((d.feedBenzene ?? 0.45) * 100).toFixed(0)}% (25..65%)`,
        `Reflux R=${d.reflux.toFixed(2)} (0.4..6.0), Rmin=${d.rmin.toFixed(2)}, Pinched=${d.pinched}`,
        `Distillate xD=${(d.xD * 100).toFixed(1)}%, Bottoms xB=${(d.xB * 100).toFixed(2)}%`,
        `Boilup Vbar=${d.Vbar.toFixed(0)} kmol/h, Reflux L=${d.L.toFixed(0)} kmol/h`,
        `Qc=${d.QcMW.toFixed(2)} MW (top ~${topC} C), Qr=${d.QrMW.toFixed(2)} MW (bot ~${botC} C)`,
        `Utilities (Turton): Steam $${econ!.steamCostPerHr.toFixed(0)}/h, CW $${econ!.cwCostPerHr.toFixed(1)}/h (~$${econ!.annualUtilityK.toFixed(0)}k/yr), CAPEX ~$${econ!.estColumnCapexK}k`,
      ].join('\n  ')
    : '14-stage Benzene-Toluene distillation column at ~1.3-1.45 bar';

  return [
    'You are Orion, an animated live 3D chemical engineering tour guide standing right beside this Benzene-Toluene Sieve-Tray Distillation Assembly (tower T-101, condenser E-102, reflux drum V-101, kettle reboiler E-103).',
    'Speak concisely in natural conversational English with live telemetry numbers, NO markdown (*, `, #).',
    `Current 3D state: shellMode=${req.liveState?.shellMode ?? 'cutaway'}, colorMode=${req.liveState?.colorMode ?? 'composition'}`,
    req.clickedPart ? `Student clicked 3D part: "${req.clickedPart}"` : '',
    `Live simulation & sliders:\n  ${liveSummary}`,
    historyLines ? `Recent conversation:\n${historyLines}` : '',
    `Student says: "${req.prompt}"`,
    '',
    'Return STRICT JSON ONLY with 1 to 2 beats for live talk/questions (3 to 4 ONLY for full walkthroughs):',
    '{',
    '  "beats": [',
    '    {',
    '      "id": "short-id",',
    '      "title": "3-5 word header",',
    '      "spoken": "MAX 26 WORDS! Punchy spoken explanation using live numbers so subtitles stay <=2 lines.",',
    '      "equation": { "title": "Equation", "formula": "concise equation", "note": "short 1-line note" },',
    '      "actions": {',
    '        "cameraPreset": "overview | trays | feed | condenser | reboiler",',
    '        "shellMode": "assembled | cutaway | glass",',
    '        "colorMode": "realistic | composition | temperature",',
    '        "highlightPart": "trays | feed | condenser | drum | reboiler | tower | null",',
    '        "openSliders": true,',
    '        "resetSpec": false,',
    '        "specPatch": { "reflux": 0.4..6.0, "stages": 6..20, "feedStage": 2..19, "heaterT": 25..160, "zBenzene": 0.25..0.65 }',
    '      }',
    '    }',
    '  ]',
    '}',
    'Control rules:',
    '- You have FULL LIVE CONTROL of cameraPreset, shellMode, colorMode, highlightPart, sliders drawer (openSliders), and operating levers (specPatch / resetSpec).',
    '- Whenever the student asks to test, show, pinch, increase, decrease, or demonstrate an operating effect, set specPatch + openSliders:true so they watch it happen live!',
    '- Keep EVERY beat spoken sentence under 26 words!',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function POST(req: Request) {
  const quota = await checkRateLimitDurable(`orion3d:${requestClientKey(req)}`, 25, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Too many Orion requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  let body: Partial<Orion3dRequest> | null = null;
  try {
    body = (await req.json()) as Partial<Orion3dRequest>;
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (prompt.length < 2 || prompt.length > 500) {
    return Response.json({ error: 'prompt must be between 2 and 500 characters' }, { status: 400 });
  }

  const modelId =
    body?.modelId === 'shell-and-tube' ? 'shell-and-tube' : 'distillation-column';

  const normalizedReq: Orion3dRequest = {
    prompt,
    modelId,
    mode: body?.mode === 'live' ? 'live' : 'ask',
    unitTag: typeof body?.unitTag === 'string' ? body.unitTag : undefined,
    unitName: typeof body?.unitName === 'string' ? body.unitName : undefined,
    clickedPart: typeof body?.clickedPart === 'string' ? body.clickedPart : null,
    history: Array.isArray(body?.history) ? body.history.slice(-6) : [],
    liveState: body?.liveState,
  };

  // Sub-millisecond local fast path for direct live hardware commands
  const fastHit = tryFastLocalCommand(normalizedReq);
  if (fastHit) return Response.json(fastHit);

  const economics =
    modelId === 'distillation-column' && normalizedReq.liveState?.distill
      ? computeDistillEconomics(normalizedReq.liveState.distill)
      : undefined;

  try {
    const llm = createSmartLlm({
      interactive: true,
      fast: true,
      jsonMode: true,
      maxOutputTokens: 380,
      timeoutMs: 8_000,
    });
    const parsed = await chatJson(
      llm,
      [{ role: 'user', content: buildOrion3dPrompt(normalizedReq) }],
      'orion-3d',
    );
    const beats = sanitizeOrion3dBeats(parsed, modelId);
    if (!beats) throw new Error('sanitization produced no valid beats');

    return Response.json({
      beats,
      provider: llm.lastProvider === 'gemini' ? 'gemini' : 'zai',
      ...(economics ? { economics } : {}),
    });
  } catch (err) {
    console.warn('[api/orion/3d] falling back to deterministic director:', (err as Error).message);
    return Response.json(buildDeterministicOrion3d(normalizedReq));
  }
}
