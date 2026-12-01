import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Table } from './index.js'

export function SeriesChart({
  label,
  data,
}: {
  label: string
  data: { period: string; value: number }[]
}) {
  return (
    <figure className="ss-chart">
      <figcaption>{label}</figcaption>
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={data} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="period" stroke="var(--muted)" />
          <YAxis stroke="var(--muted)" />
          <Tooltip />
          <Area
            dataKey="value"
            stroke="var(--primary)"
            fill="var(--primary)"
            fillOpacity={0.22}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
      <details>
        <summary>Data table</summary>
        <Table
          caption={label}
          columns={['Period', 'Value']}
          rows={data.map((row) => ({
            key: row.period,
            cells: [row.period, row.value],
          }))}
        />
      </details>
    </figure>
  )
}
