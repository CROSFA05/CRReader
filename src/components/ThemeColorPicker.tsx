import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
  type HsvColor,
} from '../themeColors';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

interface ThemeColorPickerProps {
  label: string;
  value: string;
  presets: string[];
  onChange: (value: string) => void;
}

interface PickerState {
  value: string;
  hsv: HsvColor;
  hexInput: string;
}

export function ThemeColorPicker({
  label,
  value,
  presets,
  onChange,
}: ThemeColorPickerProps) {
  const normalizedValue = normalizeHexColor(value) ?? '#000000';
  const [state, setState] = useState<PickerState>(() => ({
    value: normalizedValue,
    hsv: hexToHsv(normalizedValue),
    hexInput: normalizedValue,
  }));
  const areaRef = useRef<HTMLDivElement>(null);

  if (state.value !== normalizedValue) {
    setState({
      value: normalizedValue,
      hsv: hexToHsv(normalizedValue),
      hexInput: normalizedValue,
    });
  }
  const current =
    state.value === normalizedValue
      ? state
      : {
          value: normalizedValue,
          hsv: hexToHsv(normalizedValue),
          hexInput: normalizedValue,
        };
  const { hsv, hexInput } = current;

  const applyHsv = (next: { h: number; s: number; v: number }) => {
    const hex = hsvToHex(next);
    setState({ value: hex, hsv: next, hexInput: hex });
    onChange(hex);
  };

  const updateFromPointer = (clientX: number, clientY: number) => {
    const area = areaRef.current;
    if (!area) return;
    const rect = area.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
    const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
    applyHsv({ h: hsv.h, s, v });
  };

  const handleAreaPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateFromPointer(event.clientX, event.clientY);
  };

  const handleAreaPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
    event.preventDefault();
    updateFromPointer(event.clientX, event.clientY);
  };

  const handleAreaPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  const handleAreaKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      applyHsv({ ...hsv, s: clamp(hsv.s - step, 0, 100) });
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      applyHsv({ ...hsv, s: clamp(hsv.s + step, 0, 100) });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      applyHsv({ ...hsv, v: clamp(hsv.v + step, 0, 100) });
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      applyHsv({ ...hsv, v: clamp(hsv.v - step, 0, 100) });
    }
  };

  const handleHexChange = (raw: string) => {
    const normalized = normalizeHexColor(raw);
    if (!normalized) {
      setState((prev) => ({ ...prev, hexInput: raw }));
      return;
    }
    setState({
      value: normalized,
      hsv: hexToHsv(normalized),
      hexInput: raw,
    });
    onChange(normalized);
  };

  const commitHexInput = () => {
    const normalized = normalizeHexColor(hexInput);
    if (!normalized) {
      setState((prev) => ({ ...prev, hexInput: normalizedValue }));
      return;
    }
    if (normalized !== normalizedValue) {
      setState({
        value: normalized,
        hsv: hexToHsv(normalized),
        hexInput: normalized,
      });
      onChange(normalized);
    } else {
      setState((prev) => ({ ...prev, hexInput: normalized }));
    }
  };

  const applyPreset = (preset: string) => {
    const normalized = normalizeHexColor(preset);
    if (!normalized) return;
    setState({
      value: normalized,
      hsv: hexToHsv(normalized),
      hexInput: normalized,
    });
    onChange(normalized);
  };

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-app)] p-3 text-xs">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="h-5 w-5 rounded-md border border-black/25 shadow-inner"
            style={{ backgroundColor: normalizedValue }}
          />
          <span className="font-medium text-[var(--text-primary)]">
            Elegir color: {label}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {normalizedValue}
        </span>
      </div>

      <div
        ref={areaRef}
        role="slider"
        tabIndex={0}
        aria-label={`Saturación y brillo de ${label}`}
        aria-valuetext={`Saturación ${Math.round(hsv.s)}%, brillo ${Math.round(hsv.v)}%`}
        onPointerDown={handleAreaPointerDown}
        onPointerMove={handleAreaPointerMove}
        onPointerUp={handleAreaPointerEnd}
        onPointerCancel={handleAreaPointerEnd}
        onKeyDown={handleAreaKeyDown}
        className="relative h-36 w-full cursor-crosshair touch-none rounded-lg border border-black/20 shadow-inner outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        style={{
          backgroundColor: `hsl(${hsv.h} 100% 50%)`,
          backgroundImage:
            'linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, rgba(255,255,255,0))',
        }}
      >
        <span
          className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: normalizedValue,
          }}
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block">
          <span className="mb-1 block text-[11px] text-[var(--text-muted)]">
            Tono
          </span>
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={Math.round(hsv.h)}
            onChange={(event) => applyHsv({ ...hsv, h: Number(event.target.value) })}
            aria-label={`Tono de ${label}`}
            className="theme-hue-range w-full cursor-pointer"
            style={{
              background:
                'linear-gradient(90deg, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] text-[var(--text-muted)]">
            Código hex
          </span>
          <input
            type="text"
            value={hexInput}
            onChange={(event) => handleHexChange(event.target.value)}
            onBlur={commitHexInput}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitHexInput();
              }
            }}
            onFocus={(event) => event.currentTarget.select()}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-label={`Código hexadecimal de ${label}`}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-2 font-mono text-xs uppercase text-[var(--text-primary)] sm:w-28"
          />
        </label>
      </div>

      <div className="mt-3">
        <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">
          Sugerencias
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const normalizedPreset = normalizeHexColor(preset) ?? preset;
            const selected = normalizedPreset === normalizedValue;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                title={normalizedPreset}
                aria-label={`Usar color ${normalizedPreset} para ${label}`}
                aria-pressed={selected}
                className={`h-11 w-11 rounded-lg border-2 transition hover:scale-105 md:h-8 md:w-8 ${
                  selected
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/35'
                    : 'border-black/20'
                }`}
                style={{ backgroundColor: normalizedPreset }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
