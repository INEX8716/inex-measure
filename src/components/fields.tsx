import { OPT_CHOICES, OPT_LABELS, withOption, type ScreenOptions } from '../types/measure.ts'

type NumberInputProps = {
  value: number
  onChange: (value: number) => void
  disabled?: boolean
  label: string
  className: string
}

/** 0은 빈칸으로 보여 준다. 휴대폰에서 숫자 키패드가 뜬다. */
export function NumberInput({ value, onChange, disabled, label, className }: NumberInputProps) {
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      disabled={disabled}
      value={value || ''}
      onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 5)))}
      className={className}
    />
  )
}

type OptionButtonsProps = {
  options: ScreenOptions
  onChange: (next: ScreenOptions) => void
  disabled?: boolean
  columns?: boolean
}

export function OptionButtons({ options, onChange, disabled, columns }: OptionButtonsProps) {
  return (
    <div className={columns ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>
      {OPT_LABELS.map(([key, label]) => (
        <div key={key}>
          <span className="text-[10px] font-extrabold text-slate-500">{label}</span>
          <div className="mt-0.5 flex flex-wrap gap-1">
            {OPT_CHOICES[key].map((v) => (
              <button
                key={v}
                type="button"
                disabled={disabled}
                aria-pressed={options[key] === v}
                onClick={() => onChange(withOption(options, key, v))}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold ${
                  options[key] === v ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
