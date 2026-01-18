import type { Parameter } from '../api/types'

interface ParameterPanelProps {
  parameters: Parameter[]
  onChange: (name: string, value: number) => void
  disabled?: boolean
}

export default function ParameterPanel({ parameters, onChange, disabled }: ParameterPanelProps) {
  return (
    <div className="space-y-4">
      {parameters.map((param) => (
        <div key={param.name}>
          <div className="flex justify-between text-sm mb-1">
            <label className="font-medium text-gray-700">{param.name}</label>
            <span className="text-gray-500">
              {param.value} {param.unit}
            </span>
          </div>
          <input
            type="range"
            min={param.min}
            max={param.max}
            step={param.step}
            value={param.value}
            onChange={(e) => onChange(param.name, parseFloat(e.target.value))}
            disabled={disabled}
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer disabled:opacity-50"
          />
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>{param.min}</span>
            <span>{param.max}</span>
          </div>
        </div>
      ))}
    </div>
  )
}
