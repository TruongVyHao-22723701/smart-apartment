import { FILL, STROKE, axisTicks, formatNumber, niceMax } from '../../ui/charts/tones';
import { fmt2 } from './format';
import type { Explain } from './help';
import { Panel } from './shared';
import type { UnitDetailDto, Utility } from './types';

type Strip = NonNullable<UnitDetailDto['peer_strip']>;
type Badge = UnitDetailDto['u5b'];

const W = 560;
const PAD = 24;
const R = 6;
const ROW = 13;
const AXIS_GAP = 20;

/** The question above the strip, worded after the level the flat was given. */
export function peerStripTitle(badge: Badge | undefined): string {
  if (badge === 'high') return 'Vì sao căn này được xếp mức cao?';
  if (badge === 'low') return 'Vì sao căn này được xếp mức thấp?';
  if (badge === 'mid') return 'Vì sao căn này được xếp mức trung bình?';
  return 'Căn này đứng ở đâu so với các căn giống mình?';
}

/** Where every dot goes: x by value, y stacked in rows so equal values do not hide each other. Pure, for the test. */
export function layoutDots(values: readonly number[], x: (v: number) => number) {
  const rows: number[][] = [];
  return values.map((v) => {
    const px = x(v);
    let row = rows.findIndex((r) => r.every((o) => Math.abs(o - px) >= R * 2 + 1));
    if (row < 0) {
      row = rows.length;
      rows.push([]);
    }
    rows[row]!.push(px);
    return { x: px, row };
  });
}

/** One sentence that says what the picture shows, for the screen reader and for whoever does not read dots. */
export function peerStripSentence(strip: Strip, code: string): string {
  const n = strip.values.length;
  const unit = strip.unit_label;
  if (strip.self === null)
    return `Căn ${code} chưa có số để đặt lên dải: nhóm có ${n} căn, mức ở giữa là ${fmt2(strip.median)} ${unit}.`;
  const less = strip.values.filter((v) => v < strip.self!).length;
  const more = strip.values.filter((v) => v > strip.self!).length;
  const where =
    strip.self > strip.median
      ? 'cao hơn mức ở giữa'
      : strip.self < strip.median
        ? 'thấp hơn mức ở giữa'
        : 'bằng mức ở giữa';
  return (
    `Căn ${code} dùng ${fmt2(strip.self)} ${unit}, ${where} (${fmt2(strip.median)} ${unit}) của ${n} căn giống mình. ` +
    `Có ${less} căn dùng ít hơn và ${more} căn dùng nhiều hơn.`
  );
}

function explainOf(strip: Strip, utility: Utility, group: string | null): Explain {
  const per = utility === 'water' ? 'số người ở' : 'diện tích căn';
  return {
    what: `Mỗi chấm là một căn trong nhóm các căn giống mình${group ? ` (${group})` : ''}, cho biết căn đó dùng bao nhiêu ${strip.unit_label} trong tháng.`,
    source: `Chỉ số ${utility === 'water' ? 'đồng hồ nước' : 'điện'} đã nhập của các căn trong nhóm (dữ liệu giả lập). Dải không ghi tên hay mã của căn nào ngoài căn đang xem.`,
    calc: `Mức dùng của từng căn chia cho ${per}, rồi xếp từ thấp đến cao. Mức ở giữa là số nằm chính giữa dãy đã xếp.`,
    read: 'Chấm càng sang phải là căn dùng càng nhiều. Hình thoi là căn này; vạch đứt là mức ở giữa. Nếu hình thoi nằm xa về bên phải, căn này dùng nhiều hơn phần lớn các căn giống mình.',
    shows:
      'Căn này nằm lẫn trong số đông, hay đứng lệch hẳn ra một phía so với các căn giống mình.',
  };
}

/**
 * K1: the strip of dots behind the level given to a flat. Hand-drawn SVG (D-186), numbers only: the group comes
 * without flat codes or ids (AC-07, D-022). The same facts are written out as a sentence and a table.
 */
export function PeerStrip({
  strip,
  badge,
  utility,
  unitCode,
  group,
}: {
  strip: Strip;
  badge: Badge | undefined;
  utility: Utility;
  unitCode: string;
  group: string | null;
}) {
  const values = strip.values;
  const lo = Math.min(...values, strip.self ?? Infinity);
  const hi = Math.max(...values, strip.self ?? -Infinity);
  const top = niceMax(hi * 1.05);
  const min = Math.max(0, Math.min(lo * 0.95, top - top / 4));
  const span = top - min || 1;
  const x = (v: number) => PAD + ((v - min) / span) * (W - PAD * 2);
  const dots = layoutDots(values, x);
  const rows = Math.max(1, ...dots.map((d) => d.row + 1));
  const axisY = rows * ROW + 26;
  const H = axisY + AXIS_GAP + 24;
  const ticks = axisTicks(span, 4).map((t) => min + t);
  const sentence = peerStripSentence(strip, unitCode);

  return (
    <Panel
      id="u-peers"
      title={peerStripTitle(badge)}
      lead="Mỗi chấm là một căn trong nhóm các căn giống mình; càng sang phải là càng dùng nhiều."
      reading={sentence}
      explain={explainOf(strip, utility, group)}
    >
      <figure className="space-y-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Dải điểm ${strip.unit_label} của ${values.length} căn giống căn ${unitCode}. ${sentence}`}
          className="h-auto w-full"
          preserveAspectRatio="xMidYMid meet"
        >
          <line
            x1={PAD}
            x2={W - PAD}
            y1={axisY}
            y2={axisY}
            className={STROKE.muted}
            strokeWidth={1}
          />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={axisY} y2={axisY + 4} className={STROKE.muted} />
              <text
                x={x(t)}
                y={axisY + 18}
                textAnchor="middle"
                fontSize="11"
                className={FILL.muted}
              >
                {formatNumber(Math.round(t * 10) / 10)}
              </text>
            </g>
          ))}
          {values.map((v, i) => {
            const d = dots[i]!;
            return (
              <circle
                key={`${v}:${i}`}
                cx={d.x}
                cy={axisY - 12 - d.row * ROW}
                r={R}
                fillOpacity={0.45}
                className={`${FILL.muted} ${STROKE.muted}`}
                strokeWidth={1}
              />
            );
          })}
          <line
            x1={x(strip.median)}
            x2={x(strip.median)}
            y1={4}
            y2={axisY}
            strokeWidth={2}
            strokeDasharray="6 4"
            className={STROKE.info}
          />
          {strip.self !== null && (
            <polygon
              points={`${x(strip.self)},${axisY - 10} ${x(strip.self) + 9},${axisY} ${x(strip.self)},${axisY + 10} ${x(strip.self) - 9},${axisY}`}
              strokeWidth={2}
              className={`${FILL.ink} ${STROKE.accent}`}
            />
          )}
        </svg>
        <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          <span>
            <span aria-hidden="true">●</span> Một căn giống mình
          </span>
          {strip.self !== null && (
            <span>
              <span aria-hidden="true">◆</span> Căn này: {fmt2(strip.self)} {strip.unit_label}
            </span>
          )}
          <span>
            <span aria-hidden="true">┆</span> Mức ở giữa: {fmt2(strip.median)} {strip.unit_label}
          </span>
        </figcaption>
        <table className="sr-only">
          <caption>
            {`Mức dùng mỗi ${utility === 'water' ? 'người' : 'mét vuông'} của các căn giống căn ${unitCode}`}
          </caption>
          <thead>
            <tr>
              <th scope="col">Chỉ tiêu</th>
              <th scope="col">Giá trị ({strip.unit_label})</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Căn này</th>
              <td>{fmt2(strip.self)}</td>
            </tr>
            <tr>
              <th scope="row">Mức ở giữa của nhóm</th>
              <td>{fmt2(strip.median)}</td>
            </tr>
            <tr>
              <th scope="row">Thấp nhất trong nhóm</th>
              <td>{fmt2(values[0])}</td>
            </tr>
            <tr>
              <th scope="row">Cao nhất trong nhóm</th>
              <td>{fmt2(values[values.length - 1])}</td>
            </tr>
            <tr>
              <th scope="row">Số căn trong nhóm</th>
              <td>{values.length}</td>
            </tr>
          </tbody>
        </table>
      </figure>
    </Panel>
  );
}
