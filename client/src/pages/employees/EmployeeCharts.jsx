import { useEffect, useRef, useState } from 'react';
import {
    ResponsiveContainer, BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell,
    RadarChart, Radar, PolarGrid, PolarAngleAxis, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import {
    BarChart2, BarChartHorizontal, LineChart as LineIcon, AreaChart as AreaIcon, PieChart as PieIcon,
    Donut, Radar as RadarIcon, Target, Menu, Maximize, Printer, Download, FileText, ChevronDown,
} from 'lucide-react';

const COLORS = ['#54c683', '#f94f58', '#3f8efc', '#f7ae5b', '#b96bff', '#06b6d4'];
const STATUS_COLORS = { 'On Job': '#54c683', Resigned: '#f94f58', Absconded: '#3f8efc', Terminated: '#f7ae5b', Probation: '#b96bff', Inactive: '#94a3b8' };
const TYPES = {
    bar: ['Bar Chart', BarChart2], hbar: ['Horizontal Bar', BarChartHorizontal], line: ['Line Chart', LineIcon],
    area: ['Area Chart', AreaIcon], pie: ['Pie Chart', PieIcon], doughnut: ['Doughnut', Donut],
    radar: ['Radar Chart', RadarIcon], polar: ['Polar Chart', Target],
};
const ALL = Object.keys(TYPES);
const MULTI = ['bar', 'line', 'area', 'radar']; // types that can show two series
const AXIS = { fontSize: 11, fill: '#94a3b8' };
const ANIM = { animationDuration: 800, animationEasing: 'ease-out' };
const BOX = 'flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition';
const TIP = {
    contentStyle: { background: '#1e293b', border: '1px solid #334155', borderRadius: 10, fontSize: 12, padding: '6px 10px' },
    labelStyle: { color: '#fff', fontWeight: 700 },
    itemStyle: { color: '#e2e8f0', padding: 0 },
    cursor: { fill: 'rgba(148,163,184,0.12)', stroke: 'rgba(148,163,184,0.3)' },
    wrapperStyle: { zIndex: 10, outline: 'none' },
};

/* ---------- export helpers ---------- */
function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function buildSvg(node, title, legend) {
    const svg = node?.querySelector('svg.recharts-surface');
    if (!svg) return null;
    const { width: w, height: h } = svg.getBoundingClientRect();
    const inner = svg.cloneNode(true);
    inner.setAttribute('y', 30);
    const rows = legend.map((l, i) => `<g transform="translate(16,${h + 48 + i * 18})"><circle r="4" cy="-4" fill="${l.color}"/><text x="10" font-size="12" fill="#334155">${esc(l.label)}</text></g>`).join('');
    const height = h + 48 + legend.length * 18;
    const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/><text x="${w / 2}" y="20" text-anchor="middle" font-size="14" font-weight="700" fill="#0f172a">${esc(title)}</text>${new XMLSerializer().serializeToString(inner)}${rows}</svg>`;
    return { text, width: w, height };
}

function toCanvas({ text, width, height }) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const c = document.createElement('canvas');
            c.width = width * 2;
            c.height = height * 2;
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            resolve(c);
        };
        img.onerror = reject;
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    });
}

// One-page PDF holding the chart as a JPEG, so no extra library is needed
function toPdf(canvas) {
    const jpg = Uint8Array.from(atob(canvas.toDataURL('image/jpeg', 0.95).split(',')[1]), (c) => c.charCodeAt(0));
    const w = canvas.width / 2;
    const h = canvas.height / 2;
    const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    const parts = [];
    const offsets = [];
    let size = 0;
    const add = (p) => { parts.push(p); size += p.length; };
    const obj = (body) => { offsets.push(size); add(`${offsets.length} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
    add('%PDF-1.4\n');
    obj(['<</Type/Catalog/Pages 2 0 R>>']);
    obj(['<</Type/Pages/Kids[3 0 R]/Count 1>>']);
    obj([`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`]);
    obj([`<</Type/XObject/Subtype/Image/Width ${canvas.width}/Height ${canvas.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`, jpg, '\nendstream']);
    obj([`<</Length ${draw.length}>>\nstream\n${draw}\nendstream`]);
    const xref = size;
    add(`xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
}

/* ---------- dropdown ---------- */
function Dropdown({ label, button, right, children }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="relative">
            <button type="button" aria-label={label} aria-expanded={open} className={BOX} onClick={() => setOpen(!open)}>{button}</button>
            {open && (
                <>
                    <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
                    <div className={`absolute top-full mt-1 z-30 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-xl ${right ? 'right-0' : 'left-0'}`} onClick={() => setOpen(false)}>
                        {children}
                    </div>
                </>
            )}
        </div>
    );
}
function Item({ icon: Icon, active, onClick, children }) {
    return (
        <button type="button" onClick={onClick} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${active ? 'bg-emerald-200 text-slate-900' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
            <Icon size={15} />{children}
        </button>
    );
}

/* ---------- chart drawing (returns one recharts element) ---------- */
function drawChart(type, data, series, colorOf, center) {
    const single = series.length === 1;
    const first = series[0];
    const grid = <CartesianGrid stroke="#94a3b8" strokeOpacity={0.15} vertical={false} />;

    if (type === 'bar' || type === 'hbar') {
        const flat = type === 'hbar';
        return (
            <BarChart data={data} layout={flat ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                {grid}
                {flat ? <XAxis type="number" allowDecimals={false} tick={AXIS} /> : <XAxis dataKey="label" tick={AXIS} tickLine={false} interval={0} angle={-30} textAnchor="end" height={50} />}
                {flat ? <YAxis type="category" dataKey="label" width={90} tick={AXIS} /> : <YAxis width={28} allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />}
                <Tooltip {...TIP} />
                {series.map((s) => (
                    <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={flat ? [0, 6, 6, 0] : [6, 6, 0, 0]} maxBarSize={30} {...ANIM}>
                        {single && data.map((d, i) => <Cell key={d.label} fill={colorOf(d, i)} />)}
                    </Bar>
                ))}
            </BarChart>
        );
    }

    if (type === 'line' || type === 'area') {
        const Wrap = type === 'line' ? LineChart : AreaChart;
        const Shape = type === 'line' ? Line : Area;
        return (
            <Wrap data={data} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                {grid}
                <XAxis dataKey="label" tick={AXIS} tickLine={false} interval={0} angle={-20} textAnchor="end" height={45} padding={{ left: 20 }} />
                <YAxis width={28} allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip {...TIP} />
                {series.map((s) => (
                    <Shape key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.18} strokeWidth={2.5} dot={{ r: 3.5, fill: s.color }} activeDot={{ r: 6 }} {...ANIM} />
                ))}
            </Wrap>
        );
    }

    if (type === 'radar') {
        return (
            <RadarChart data={data} outerRadius="70%">
                <PolarGrid stroke="#94a3b8" strokeOpacity={0.25} />
                <PolarAngleAxis dataKey="label" tick={AXIS} />
                <Tooltip {...TIP} />
                {series.map((s) => <Radar key={s.key} dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.25} strokeWidth={2} {...ANIM} />)}
            </RadarChart>
        );
    }

    if (type === 'polar') {
        const max = Math.max(...data.map((d) => d[first.key]), 1);
        const step = 360 / Math.max(data.length, 1);
        return (
            <PieChart>
                <Tooltip {...TIP} />
                {data.map((d, i) => (
                    <Pie key={d.label} data={[d]} dataKey={() => 1} nameKey="label" startAngle={90 - i * step} endAngle={90 - (i + 1) * step} outerRadius={`${Math.round((Math.sqrt(d[first.key] / max)) * 90)}%`} fill={colorOf(d, i)} stroke="none" {...ANIM} />
                ))}
            </PieChart>
        );
    }

    const ring = type === 'doughnut';
    return (
        <PieChart>
            <Pie data={data} dataKey={first.key} nameKey="label" innerRadius={ring ? '62%' : 0} outerRadius="90%" startAngle={90} endAngle={-270} stroke="none" {...ANIM}>
                {data.map((d, i) => <Cell key={d.label} fill={colorOf(d, i)} />)}
            </Pie>
            <Tooltip {...TIP} />
            {ring && center != null && <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle" fontSize="28" fontWeight="800" fill="#94a3b8">{center}</text>}
        </PieChart>
    );
}

function ChartCard({ title, data, series, defaultType, colorMap, center, wide }) {
    const [type, setType] = useState(defaultType);
    const [full, setFull] = useState(false);
    const card = useRef(null);
    const body = useRef(null);
    const single = series.length === 1;
    const colorOf = (d, i) => colorMap?.[d.label] ?? COLORS[i % COLORS.length];
    const legend = single
        ? data.map((d, i) => ({ label: `${d.label} (${d[series[0].key]})`, color: colorOf(d, i) }))
        : series.map((s) => ({ label: s.name, color: s.color }));
    const file = title.replace(/[^\w]+/g, '-');
    const TypeIcon = TYPES[type][1];
    const empty = !data.some((d) => series.some((s) => d[s.key] > 0));

    useEffect(() => {
        const sync = () => setFull(document.fullscreenElement === card.current);
        document.addEventListener('fullscreenchange', sync);
        return () => document.removeEventListener('fullscreenchange', sync);
    }, []);

    const image = async (kind) => {
        const svg = buildSvg(body.current, title, legend);
        if (!svg) return;
        if (kind === 'svg') return save(new Blob([svg.text], { type: 'image/svg+xml' }), `${file}.svg`);
        const canvas = await toCanvas(svg);
        if (kind === 'pdf') return save(toPdf(canvas), `${file}.pdf`);
        canvas.toBlob((b) => save(b, `${file}.${kind}`), kind === 'jpg' ? 'image/jpeg' : 'image/png', 0.95);
    };
    const print = () => {
        const svg = buildSvg(body.current, title, legend);
        const win = svg && window.open('', '_blank');
        if (!win) return;
        win.document.write(svg.text);
        win.document.close();
        win.focus();
        win.print();
    };
    const table = () => [['Name', ...series.map((s) => s.name)], ...data.map((d) => [d.label, ...series.map((s) => d[s.key])])];
    const csv = () => save(new Blob([table().map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }), `${file}.csv`);
    const xls = () => save(new Blob([`<meta charset="utf-8"><table>${table().map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`], { type: 'application/vnd.ms-excel' }), `${file}.xls`);

    return (
        <div ref={card} className={`flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm hover:shadow-lg transition-shadow ${wide ? 'lg:col-span-3' : ''}`}>
            <div className="flex items-center justify-between gap-2">
                <Dropdown label="Change chart type" button={<><TypeIcon size={15} /><ChevronDown size={12} /></>}>
                    {(single ? ALL : MULTI).map((t) => <Item key={t} icon={TYPES[t][1]} active={t === type} onClick={() => setType(t)}>{TYPES[t][0]}</Item>)}
                </Dropdown>
                <h3 className="text-center text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h3>
                <Dropdown label="Export chart" right button={<><Menu size={15} /><ChevronDown size={12} /></>}>
                    <Item icon={Maximize} onClick={() => (full ? document.exitFullscreen() : card.current.requestFullscreen())}>{full ? 'Exit full screen' : 'View in full screen'}</Item>
                    <Item icon={Printer} onClick={print}>Print chart</Item>
                    <Item icon={Download} onClick={() => image('png')}>Download PNG</Item>
                    <Item icon={Download} onClick={() => image('jpg')}>Download JPEG</Item>
                    <Item icon={FileText} onClick={() => image('pdf')}>Download PDF</Item>
                    <Item icon={FileText} onClick={() => image('svg')}>Download SVG</Item>
                    <Item icon={FileText} onClick={csv}>Download CSV</Item>
                    <Item icon={FileText} onClick={xls}>Download XLS</Item>
                </Dropdown>
            </div>

            <div ref={body} className={`mt-2 ${full ? 'flex-1 min-h-0' : 'h-56'}`}>
                {empty ? (
                    <p className="flex h-full items-center justify-center text-xs text-slate-400">No data yet</p>
                ) : (
                    <ResponsiveContainer key={type} width="100%" height="100%">
                        {drawChart(type, data, series, colorOf, center)}
                    </ResponsiveContainer>
                )}
            </div>

            <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                {(['pie', 'doughnut', 'polar'].includes(type) || !single) && legend.map((l) => (
                    <span key={l.label} className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: l.color }} />{l.label}
                    </span>
                ))}
            </div>
        </div>
    );
}

export default function EmployeeCharts({ charts }) {
    const rows = (list, label, value) => (list ?? []).map((r) => ({ label: r[label], value: r[value] }));
    const one = [{ key: 'value', name: 'Employees', color: COLORS[0] }];
    const s = charts?.summary;
    const summary = s
        ? [{ label: 'New Joiners', value: s.newJoiners }, { label: 'Exits', value: s.exits }, { label: 'Confirmation Due', value: s.confirmationDue }]
        : [];

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <ChartCard title="Employees by Department" defaultType="bar" series={one} data={rows(charts?.departments, 'name', 'count').sort((a, b) => b.value - a.value)} />
            <ChartCard title="Experience Distribution" defaultType="area" series={one} data={rows(charts?.experience, 'tenure', 'count')} />
            <ChartCard title="Employment Status" defaultType="doughnut" series={one} colorMap={STATUS_COLORS} center={charts?.total} data={rows(charts?.status, 'name', 'value').filter((d) => d.value > 0)} />
            <ChartCard title="Gender Ratio" defaultType="pie" series={one} data={rows(charts?.gender, 'name', 'value')} />
            <ChartCard
                title="Joining vs Exit"
                defaultType="line"
                series={[{ key: 'joining', name: 'Joining', color: '#54c683' }, { key: 'exit', name: 'Exit', color: '#f94f58' }]}
                data={(charts?.trend ?? []).map((t) => ({ label: t.month, joining: t.joining, exit: t.exit }))}
            />
            <ChartCard title="Employment Type" defaultType="hbar" series={one} data={rows(charts?.employmentType, 'name', 'value')} />
            <ChartCard wide title={`Joiners, Exits & Confirmation (avg experience ${s?.avgExperience ?? 0} yrs)`} defaultType="radar" series={one} data={summary} />
        </div>
    );
}