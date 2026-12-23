import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  type CSSProperties,
  type MouseEvent,
  type FocusEvent,
} from 'react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  RefreshCw,
  RotateCw,
  Loader2,
  HelpCircle,
  FileSpreadsheet,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { API_BASE_URL } from '../config/api';

interface FilterState {
  kospi100: boolean;
  kospi200: boolean;
  krx100: boolean;
  koreaValue: boolean;
  holding: boolean;
  targetPrice: boolean;
  highDividend50: boolean;
  dividendGrowth50: boolean;
  krxReits: boolean;
}

interface StockPeriod {
  from_yyyymm: string;
  to_yyyymm: string;
  dis_yyyymm: string;
}

interface StockPeriodsResponse {
  status: string;
  data: StockPeriod[];
  count?: number;
}

interface StockSumItem {
  stock_code: string;
  stock_name: string;
  last_price: number | null;
  target_price: number | null;
  target_price_85: number | null;
  target_price_89: number | null;
  stock_avg: number | null;
  today_stock_avg: number | null;
  stock_stdevp: number | null;
  stock_yn: string;
  chk_yn: string;
  dvd_amt_01: number | null;
  dvd_amt_02: number | null;
  dvd_amt_03: number | null;
  diff_50: number | null;
  diff_avg: number | null;
  rate: number | null;
  dvd_rate_01: number | null;
  dvd_rate_02: number | null;
  dvd_rate_03: number | null;
  dvd_rate_avg: number | null;
  base_yyyy: string;
  base_yyyymmdd: string;
  this_yyyymmdd: string;
  stock_info: string;
}

interface StockSumResponse {
  status?: string;
  data?: StockSumItem[];
  count?: number;
}

interface DashboardContentProps {
  isReadOnly: boolean;
  onPeriodChange?: (period: { from_yyyymm: string; to_yyyymm: string }) => void;
}

type SortKey =
  | 'stock_yn'
  | 'stock_name'
  | 'dvd_rate_avg'
  | 'dvd_rate_01'
  | 'last_price'
  | 'today_stock_avg'
  | 'diff_50'
  | 'stock_avg'
  | 'diff_avg'
  | 'rate'
  | 'dvd_rate_02'
  | 'dvd_rate_03'
  | 'dvd_amt_01'
  | 'dvd_amt_02'
  | 'dvd_amt_03';

type SortDirection = 'asc' | 'desc';

interface HeaderWithTooltipProps {
  label: string;
  tooltip?: string;
  sortIndicator?: string;
  onSort?: () => void;
}

function HeaderWithTooltip({
  label,
  tooltip,
  sortIndicator = '',
  onSort,
}: HeaderWithTooltipProps) {
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);

  const showTip = (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (!tooltip) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTip({
      x: rect.left + rect.width / 2,
      y: rect.bottom + 6,
    });
  };

  return (
    <div className="inline-flex items-center justify-center gap-1 select-none">
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="cursor-pointer hover:text-slate-900 focus:outline-none"
        >
          {label}
          {sortIndicator}
        </button>
      ) : (
        <span>{label}</span>
      )}

      {tooltip && (
        <>
          <span
            tabIndex={0}
            aria-label={`${label} 설명 보기`}
            onMouseEnter={showTip}
            onMouseMove={showTip}
            onMouseLeave={() => setTip(null)}
            onFocus={showTip}
            onBlur={() => setTip(null)}
            className="inline-flex items-center text-slate-400 hover:text-[#0066e6] cursor-help focus:outline-none"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </span>

          {tip && (
            <div
              role="tooltip"
              style={{ left: tip.x, top: tip.y }}
              className="fixed z-50 -translate-x-1/2 max-w-xs px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-[11px] font-normal leading-relaxed shadow-lg pointer-events-none whitespace-pre-line text-left"
            >
              {tooltip}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const API_BASE = (API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

const toYnFlag = (checked: boolean) => (checked ? 'Y' : '');

const toNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
};

const formatYmd = (value: string | undefined): string => {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return (value ?? '').trim();
};

const isKospi = (stockCode: string) => stockCode.trim().toUpperCase() === 'KOSPI';

const formatNumber = (value: number | string | null | undefined, maximumFractionDigits = 2): string => {
  if (value === null || value === undefined || value === '') return '';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return num.toLocaleString('ko-KR', {
    maximumFractionDigits,
  });
};

const formatClosePrice = (value: number | null | undefined, stockCode: string): string =>
  formatNumber(value, isKospi(stockCode) ? 2 : 0);

// 50차이, 차이: 마이너스일 때만 붉은색
const getNegativeRedClass = (value: number | null | undefined): string => {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'text-slate-700';
  }
  return value < 0 ? 'text-red-600 font-semibold' : 'text-slate-700';
};

// 종목명, Rate: rate 기준 구간별 폰트 색상
const getRateHighlightStyle = (rate: number | null): CSSProperties | undefined => {
  if (rate === null || Number.isNaN(rate)) return undefined;

  if (rate <= -10) {
    return { color: '#dc2626', fontWeight: 700 };
  }
  if (rate >= -10 && rate < -5) {
    return { color: '#4d7c0f', fontWeight: 700 };
  }
  if (rate > -5 && rate < 0) {
    return { color: '#7e22ce', fontWeight: 700 };
  }
  return { color: '#334155' };
};

const getDvdRateAvgStyle = (dvdRateAvg: number | null): CSSProperties | undefined => {
  if (dvdRateAvg === null || Number.isNaN(dvdRateAvg)) return undefined;

  if (dvdRateAvg >= 6) {
    return { color: '#e5484d', fontWeight: 700 };
  }
  if (dvdRateAvg >= 5) {
    return { color: '#991b1b', fontWeight: 700 };
  }
  if (dvdRateAvg >= 4) {
    return { color: '#1d4ed8', fontWeight: 700 };
  }
  if (dvdRateAvg <= 1) {
    return { color: '#64748b' };
  }

  return { color: '#0f172a' };
};

const normalizeStockSumItem = (raw: Record<string, unknown>): StockSumItem => ({
  stock_code: String(raw.stock_code ?? ''),
  stock_name: String(raw.stock_name ?? ''),
  last_price: toNullableNumber(raw.last_price),
  target_price: toNullableNumber(raw.target_price),
  target_price_85: toNullableNumber(raw.target_price_85),
  target_price_89: toNullableNumber(raw.target_price_89),
  stock_avg: toNullableNumber(raw.stock_avg),
  today_stock_avg: toNullableNumber(raw.today_stock_avg),
  stock_stdevp: toNullableNumber(raw.stock_stdevp),
  stock_yn: String(raw.stock_yn ?? ''),
  chk_yn: String(raw.chk_yn ?? ''),
  dvd_amt_01: toNullableNumber(raw.dvd_amt_01),
  dvd_amt_02: toNullableNumber(raw.dvd_amt_02),
  dvd_amt_03: toNullableNumber(raw.dvd_amt_03),
  diff_50: toNullableNumber(raw.diff_50),
  diff_avg: toNullableNumber(raw.diff_avg),
  rate: toNullableNumber(raw.rate),
  dvd_rate_01: toNullableNumber(raw.dvd_rate_01),
  dvd_rate_02: toNullableNumber(raw.dvd_rate_02),
  dvd_rate_03: toNullableNumber(raw.dvd_rate_03),
  dvd_rate_avg: toNullableNumber(raw.dvd_rate_avg),
  base_yyyy: String(raw.base_yyyy ?? ''),
  base_yyyymmdd: String(raw.base_yyyymmdd ?? ''),
  this_yyyymmdd: String(raw.this_yyyymmdd ?? ''),
  stock_info: String(raw.stock_info ?? ''),
});

export default function DashboardContent({
  isReadOnly,
  onPeriodChange,
}: DashboardContentProps) {
  const [dividendYear, setDividendYear] = useState('2023');
  const [summaryBasisLabel, setSummaryBasisLabel] = useState<string>('');
  const [baseYmd, setBaseYmd] = useState<string>('');
  const [thisYmd, setThisYmd] = useState<string>('');

  // 조회 기간 콤보박스 상태
  const [periods, setPeriods] = useState<StockPeriod[]>([]);
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('');
  const [isPeriodsLoading, setIsPeriodsLoading] = useState<boolean>(false);

  // 종목 집계 그리드 상태
  const [stockData, setStockData] = useState<StockSumItem[]>([]);
  const [isStockLoading, setIsStockLoading] = useState<boolean>(false);
  const [loadingRowCodes, setLoadingRowCodes] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string>('');

  // 테이블 정렬 상태
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // 지수 필터 상태 (게스트는 보유종목 기본 미체크)
  const [filters, setFilters] = useState<FilterState>(() => ({
    kospi100: false,
    kospi200: false,
    krx100: false,
    koreaValue: false,
    holding: !isReadOnly,
    targetPrice: false,
    highDividend50: false,
    dividendGrowth50: false,
    krxReits: false,
  }));

  const isReadOnlyRef = useRef(isReadOnly);
  isReadOnlyRef.current = isReadOnly;

  const selectedPeriod =
    periods.find((p) => `${p.from_yyyymm}-${p.to_yyyymm}` === selectedPeriodKey) ?? null;

  const latestFiltersRef = useRef(filters);
  latestFiltersRef.current = filters;

  const selectedPeriodRef = useRef<StockPeriod | null>(null);
  selectedPeriodRef.current = selectedPeriod;

  const onPeriodChangeRef = useRef(onPeriodChange);
  onPeriodChangeRef.current = onPeriodChange;

  const didInitRef = useRef(false);
  const prevReadOnlyRef = useRef(isReadOnly);
  const prevTargetPriceRef = useRef(filters.targetPrice);

  const toggleFilter = (key: keyof FilterState) => {
    if (key === 'holding' && isReadOnlyRef.current) return;
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleOpenNaverStockPopup = (stockCode: string) => {
    const code = stockCode.trim();
    if (!code) return;
    const url = `https://stock.naver.com/domestic/stock/${encodeURIComponent(code)}/price`;
    window.open(url, `naver_stock_${code}`, 'noopener,noreferrer,width=1280,height=860');
  };

  const handleRefreshRowWithTarget = async (stockCode: string) => {
    const code = stockCode.trim();
    const targetPeriod = selectedPeriodRef.current;
    if (!code || !targetPeriod || isKospi(code)) return;
    if (loadingRowCodes[code]) return;

    const currentFilters = latestFiltersRef.current;
    const holdingFlag = isReadOnlyRef.current ? '' : toYnFlag(currentFilters.holding);

    setLoadingRowCodes((prev) => ({ ...prev, [code]: true }));
    try {
      const response = await fetch(`${API_BASE}/api/stocks/stock-sum`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from_yyyymm: targetPeriod.from_yyyymm,
          to_yyyymm: targetPeriod.to_yyyymm,
          stock_code: code,
          kospi_100: toYnFlag(currentFilters.kospi100),
          kospi_200: toYnFlag(currentFilters.kospi200),
          krx_100: toYnFlag(currentFilters.krx100),
          korea_value: toYnFlag(currentFilters.koreaValue),
          kospi_highdiv50: toYnFlag(currentFilters.highDividend50),
          kospi_growth50: toYnFlag(currentFilters.dividendGrowth50),
          krx_reits: toYnFlag(currentFilters.krxReits),
          stock_yn: holdingFlag,
          target_price: 'Y',
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const json: StockSumResponse | Record<string, unknown>[] = await response.json();
      const rawList = Array.isArray(json)
        ? json
        : Array.isArray(json.data)
        ? json.data
        : [];

      const matched = rawList
        .map((row) => normalizeStockSumItem(row as Record<string, unknown>))
        .find((item) => item.stock_code.trim() === code);

      if (matched) {
        setStockData((prev) =>
          prev.map((item) => (item.stock_code.trim() === code ? matched : item))
        );
      }
    } catch (error) {
      console.error(`단일 종목 전체 갱신 실패 (${code}):`, error);
    } finally {
      setLoadingRowCodes((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
    }
  };

  const handleSort = (key: SortKey) => {
    if (key === 'stock_yn' && isReadOnlyRef.current) return;
    if (sortKey === key) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const getSortIndicator = (key: SortKey) => {
    if (sortKey !== key) return '';
    return sortDirection === 'asc' ? ' ▲' : ' ▼';
  };

  const sortedStockData = useMemo(() => {
    if (!sortKey) return stockData;

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...stockData].sort((a, b) => {
      const valA = a[sortKey];
      const valB = b[sortKey];

      if (valA === null || valA === undefined || valA === '') return 1;
      if (valB === null || valB === undefined || valB === '') return -1;

      if (typeof valA === 'number' && typeof valB === 'number') {
        return (valA - valB) * dir;
      }
      return String(valA).localeCompare(String(valB), 'ko-KR') * dir;
    });
  }, [stockData, sortKey, sortDirection]);

  const handleExportExcel = () => {
    if (sortedStockData.length === 0) return;

    const exportRows = sortedStockData.map((row) => {
      const base: Record<string, string | number | null> = {
        구분: row.stock_info,
        목표: '목표',
      };

      if (!isReadOnly) {
        base['보유'] = row.stock_yn;
      }

      base['종목코드'] = row.stock_code;
      base['종목명'] = row.stock_name;
      base['배당평균'] = row.dvd_rate_avg;
      base['배당(%)-1'] = row.dvd_rate_01;
      base['종가'] = row.last_price;
      base['평균(50)'] = row.today_stock_avg;
      base['50차이'] = row.diff_50;
      base['평균'] = row.stock_avg;
      base['차이'] = row.diff_avg;
      base['Rate'] = row.rate;
      base['Target(85%)'] = row.target_price_85;
      base['Target(89%)'] = row.target_price_89;
      base['Target'] = row.target_price;
      base['배당(%)-2'] = row.dvd_rate_02;
      base['배당(%)-3'] = row.dvd_rate_03;
      base['배당(금액)-1'] = row.dvd_amt_01;
      base['배당(금액)-2'] = row.dvd_amt_02;
      base['배당(금액)-3'] = row.dvd_amt_03;

      return base;
    });

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '종목별 투자지표');

    const periodLabel = selectedPeriod
      ? `${selectedPeriod.from_yyyymm}_${selectedPeriod.to_yyyymm}`
      : '전체';
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const fileName = `종목별_투자지표_${periodLabel}_${todayStr}.xlsx`;

    XLSX.writeFile(workbook, fileName);
  };

  const fetchStockSum = useCallback(
    async (
      periodOverride?: { from_yyyymm: string; to_yyyymm: string; dis_yyyymm?: string }
    ) => {
      const targetPeriod = periodOverride ?? selectedPeriodRef.current;
      if (!targetPeriod) return;

      const currentFilters = latestFiltersRef.current;
      const holdingFlag = isReadOnlyRef.current ? '' : toYnFlag(currentFilters.holding);

      setIsStockLoading(true);
      setErrorMsg('');

      try {
        const response = await fetch(`${API_BASE}/api/stocks/stock-sum`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from_yyyymm: targetPeriod.from_yyyymm,
            to_yyyymm: targetPeriod.to_yyyymm,
            stock_code: '',
            kospi_100: toYnFlag(currentFilters.kospi100),
            kospi_200: toYnFlag(currentFilters.kospi200),
            krx_100: toYnFlag(currentFilters.krx100),
            korea_value: toYnFlag(currentFilters.koreaValue),
            kospi_highdiv50: toYnFlag(currentFilters.highDividend50),
            kospi_growth50: toYnFlag(currentFilters.dividendGrowth50),
            krx_reits: toYnFlag(currentFilters.krxReits),
            stock_yn: holdingFlag,
            target_price: toYnFlag(currentFilters.targetPrice),
          }),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const json: StockSumResponse | Record<string, unknown>[] = await response.json();
        const rawList = Array.isArray(json)
          ? json
          : Array.isArray(json.data)
          ? json.data
          : [];

        const mappedList = rawList.map((row) =>
          normalizeStockSumItem(row as Record<string, unknown>)
        );
        setStockData(mappedList);

        const firstBaseYear = mappedList.find((item) => item.base_yyyy)?.base_yyyy;
        if (firstBaseYear) {
          setDividendYear(firstBaseYear);
        }

        const firstBaseYmd = formatYmd(
          mappedList.find((item) => item.base_yyyymmdd)?.base_yyyymmdd
        );
        const firstThisYmd = formatYmd(
          mappedList.find((item) => item.this_yyyymmdd)?.this_yyyymmdd
        );
        setBaseYmd(firstBaseYmd);
        setThisYmd(firstThisYmd);

        const fallbackPeriodText =
          ('dis_yyyymm' in targetPeriod && targetPeriod.dis_yyyymm) ||
          selectedPeriodRef.current?.dis_yyyymm ||
          `${targetPeriod.from_yyyymm} ~ ${targetPeriod.to_yyyymm}`;

        if (firstBaseYmd && firstThisYmd) {
          setSummaryBasisLabel(`평균 집계종료일 ${firstBaseYmd} , 평균(50) ${firstThisYmd} 집계기준`);
        } else if (firstThisYmd) {
          setSummaryBasisLabel(`${firstThisYmd} 집계기준`);
        } else if (firstBaseYmd) {
          setSummaryBasisLabel(`${firstBaseYmd} 집계기준`);
        } else {
          setSummaryBasisLabel(`${fallbackPeriodText} 집계기준`);
        }
      } catch (error) {
        console.error('종목 집계 조회 실패:', error);
        setStockData([]);
        setErrorMsg('종목 집계 데이터를 불러오지 못했습니다.');
      } finally {
        setIsStockLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (prevReadOnlyRef.current === isReadOnly) return;
    prevReadOnlyRef.current = isReadOnly;

    setFilters((prev) => ({
      ...prev,
      holding: isReadOnly ? false : prev.holding,
    }));
    if (isReadOnly && sortKey === 'stock_yn') {
      setSortKey(null);
    }
    if (selectedPeriodRef.current) {
      fetchStockSum({
        from_yyyymm: selectedPeriodRef.current.from_yyyymm,
        to_yyyymm: selectedPeriodRef.current.to_yyyymm,
        dis_yyyymm: selectedPeriodRef.current.dis_yyyymm,
      });
    }
  }, [isReadOnly, sortKey, fetchStockSum]);

  useEffect(() => {
    if (prevTargetPriceRef.current === filters.targetPrice) return;
    prevTargetPriceRef.current = filters.targetPrice;

    if (selectedPeriodRef.current) {
      fetchStockSum({
        from_yyyymm: selectedPeriodRef.current.from_yyyymm,
        to_yyyymm: selectedPeriodRef.current.to_yyyymm,
        dis_yyyymm: selectedPeriodRef.current.dis_yyyymm,
      });
    }
  }, [filters.targetPrice, fetchStockSum]);

  const fetchStockPeriods = useCallback(async () => {
    setIsPeriodsLoading(true);
    setErrorMsg('');
    try {
      const response = await fetch(`${API_BASE}/api/stocks/stock-periods`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const json: StockPeriodsResponse = await response.json();
      const list = Array.isArray(json.data) ? json.data : [];
      setPeriods(list);

      if (list.length > 0) {
        const first = list[0];
        const firstKey = `${first.from_yyyymm}-${first.to_yyyymm}`;
        setSelectedPeriodKey((prev) => prev || firstKey);
        selectedPeriodRef.current = first;
        onPeriodChangeRef.current?.({
          from_yyyymm: first.from_yyyymm,
          to_yyyymm: first.to_yyyymm,
        });
        await fetchStockSum({
          from_yyyymm: first.from_yyyymm,
          to_yyyymm: first.to_yyyymm,
          dis_yyyymm: first.dis_yyyymm,
        });
      } else {
        setStockData([]);
      }
    } catch (error) {
      console.error('조회 기간 목록 불러오기 실패:', error);
      setPeriods([]);
      setStockData([]);
      setErrorMsg('조회 기간 목록을 불러오지 못했습니다.');
    } finally {
      setIsPeriodsLoading(false);
    }
  }, [fetchStockSum]);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    fetchStockPeriods();
  }, [fetchStockPeriods]);

  const handleSelectPeriod = (value: string) => {
    setSelectedPeriodKey(value);
    const matched = periods.find((p) => `${p.from_yyyymm}-${p.to_yyyymm}` === value);
    if (matched) {
      const nextPeriod = {
        from_yyyymm: matched.from_yyyymm,
        to_yyyymm: matched.to_yyyymm,
        dis_yyyymm: matched.dis_yyyymm,
      };
      selectedPeriodRef.current = matched;
      onPeriodChangeRef.current?.({
        from_yyyymm: matched.from_yyyymm,
        to_yyyymm: matched.to_yyyymm,
      });
      fetchStockSum(nextPeriod);
    }
  };

  const handleSearch = () => {
    if (!selectedPeriod) return;
    onPeriodChangeRef.current?.({
      from_yyyymm: selectedPeriod.from_yyyymm,
      to_yyyymm: selectedPeriod.to_yyyymm,
    });
    fetchStockSum(selectedPeriod);
  };

  const avgTooltip = baseYmd
    ? `10개월 선\n집계기준: ${baseYmd}`
    : '10개월 선';

  const avg50Tooltip = thisYmd
    ? `50일 선\n집계기준: ${thisYmd}`
    : '50일 선';

  const visibleColumnCount = isReadOnly ? 19 : 20;

  return (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
      {/* 상단 컨트롤 바 */}
      <header className="h-14 bg-white border-b border-slate-200/80 px-6 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="text-[17px] font-bold text-slate-900 tracking-tight whitespace-nowrap shrink-0">
            종목별 투자지표
          </h1>

          {/* 조회 기간 콤보박스 (dis_yyyymm 표시, 값은 from_yyyymm-to_yyyymm) */}
          <div className="relative flex items-center bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-700 whitespace-nowrap shrink-0">
            <CalendarIcon className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
            <select
              value={selectedPeriodKey}
              onChange={(e) => handleSelectPeriod(e.target.value)}
              disabled={isPeriodsLoading || periods.length === 0}
              aria-label="조회 기간 선택"
              className="appearance-none bg-transparent pr-5 font-medium text-slate-700 focus:outline-none cursor-pointer disabled:text-slate-400"
            >
              {periods.length === 0 ? (
                <option value="">
                  {isPeriodsLoading ? '기간 불러오는 중...' : '조회 기간 없음'}
                </option>
              ) : (
                periods.map((period) => {
                  const key = `${period.from_yyyymm}-${period.to_yyyymm}`;
                  return (
                    <option key={key} value={key}>
                      {period.dis_yyyymm}
                    </option>
                  );
                })
              )}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none -ml-4 shrink-0" />
          </div>

          {/* 파란색 조회 버튼 */}
          <button
            type="button"
            onClick={handleSearch}
            disabled={!selectedPeriod || isStockLoading}
            className="bg-[#0066e6] hover:bg-[#0055c2] disabled:bg-blue-300 text-white text-xs font-semibold px-4 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            {isStockLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            조회
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-xs text-slate-400 whitespace-nowrap shrink-0">
          {isReadOnly && (
            <span className="px-2 py-0.5 bg-amber-50 text-amber-600 border border-amber-200 rounded text-[11px] font-medium">
              게스트(조회전용)
            </span>
          )}
          <span>
            {summaryBasisLabel
              ? summaryBasisLabel
              : selectedPeriod
              ? ''
              : '기간 미선택'}
          </span>
          <button
            type="button"
            title="새로고침"
            onClick={() => fetchStockSum()}
            disabled={!selectedPeriod || isStockLoading}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isPeriodsLoading || isStockLoading ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </header>

      {/* 본문 카드형 컨테이너 영역 */}
      <main className="flex-1 p-4 overflow-hidden flex flex-col">
        <div className="w-full bg-white rounded-xl border border-slate-200/80 shadow-xs flex-1 flex flex-col overflow-hidden">

          {/* 카드 상단 필터 바 */}
          <div className="px-5 py-3 border-b border-slate-100 flex flex-col gap-2 text-xs">
            {/* 첫 번째 줄 필터 */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3.5 text-slate-600 flex-wrap">
                <span className="text-slate-400 font-semibold">※</span>
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.kospi100}
                    onChange={() => toggleFilter('kospi100')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>KOSPI 100</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.kospi200}
                    onChange={() => toggleFilter('kospi200')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>KOSPI 200</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.krx100}
                    onChange={() => toggleFilter('krx100')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>KRX 100</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.koreaValue}
                    onChange={() => toggleFilter('koreaValue')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>KOREA VALUE</span>
                </label>
              </div>

              {/* 보유종목(비게스트만) 및 목표주가 체크박스 영역 */}
              <div className="flex items-center gap-4">
                {!isReadOnly && (
                  <label className="flex items-center gap-1.5 cursor-pointer select-none font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={filters.holding}
                      onChange={() => toggleFilter('holding')}
                      className="rounded border-slate-300 text-[#0066e6] focus:ring-0 w-3.5 h-3.5"
                    />
                    <span>보유종목</span>
                  </label>
                )}

                <label className="flex items-center gap-1.5 cursor-pointer select-none font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={filters.targetPrice}
                    onChange={() => toggleFilter('targetPrice')}
                    className="rounded border-slate-300 text-[#0066e6] focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>목표주가</span>
                </label>
              </div>
            </div>

            {/* 두 번째 줄 필터 */}
            <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
              <div className="flex items-center gap-3.5 text-slate-600 flex-wrap">
                <span className="text-slate-400 font-semibold">※</span>
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.highDividend50}
                    onChange={() => toggleFilter('highDividend50')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>고배당 50</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.dividendGrowth50}
                    onChange={() => toggleFilter('dividendGrowth50')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>배당성장 50</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.krxReits}
                    onChange={() => toggleFilter('krxReits')}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>KRX 부동산리츠인프라</span>
                </label>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 text-slate-600">
                  <span>배당시작년(%) :</span>
                  <span className="font-semibold text-slate-800">{dividendYear || '-'}</span>
                </div>
                <span className="text-slate-400 inline-flex items-center gap-1 text-[11px]">
                  <HelpCircle className="w-3 h-3" />
                  <span>헤더 아이콘에 마우스를 올리면 설명이 표시됩니다</span>
                </span>
                <span className="text-slate-500 font-medium ml-2">총 {stockData.length}개 종목</span>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={sortedStockData.length === 0 || isStockLoading}
                  title="엑셀 다운로드"
                  aria-label="엑셀 다운로드"
                  className="inline-flex items-center justify-center p-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* 컴팩트 데이터 테이블 및 헤더 */}
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse whitespace-nowrap text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#f8fafc] text-slate-600 font-semibold border-b border-slate-200/80">
                <tr>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200">
                    <HeaderWithTooltip
                      label="구분"
                      tooltip={
                        'KOSPI100 , KOSPI200 , KRX100 , KOREA VALUE\n고배당 50 , 배당성장 50\nKRX 부동산리츠인프라'
                      }
                    />
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200"> </th>
                  {!isReadOnly && (
                    <th
                      onClick={() => handleSort('stock_yn')}
                      className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                    >
                      보유{getSortIndicator('stock_yn')}
                    </th>
                  )}
                  <th
                    onClick={() => handleSort('stock_name')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    종목명{getSortIndicator('stock_name')}
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200 hover:bg-slate-100">
                    <HeaderWithTooltip
                      label="배당평균"
                      tooltip="( 배당(%)-1 + 배당(%)-2 + 배당(%)-3 ) / 3"
                      sortIndicator={getSortIndicator('dvd_rate_avg')}
                      onSort={() => handleSort('dvd_rate_avg')}
                    />
                  </th>
                  <th
                    onClick={() => handleSort('dvd_rate_01')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    배당(%)-1{getSortIndicator('dvd_rate_01')}
                  </th>
                  <th
                    onClick={() => handleSort('last_price')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    종가{getSortIndicator('last_price')}
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200 hover:bg-slate-100">
                    <HeaderWithTooltip
                      label="평균(50)"
                      tooltip={avg50Tooltip}
                      sortIndicator={getSortIndicator('today_stock_avg')}
                      onSort={() => handleSort('today_stock_avg')}
                    />
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200 hover:bg-slate-100">
                    <HeaderWithTooltip
                      label="50차이"
                      tooltip="종가 - 평균(50)"
                      sortIndicator={getSortIndicator('diff_50')}
                      onSort={() => handleSort('diff_50')}
                    />
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200 hover:bg-slate-100">
                    <HeaderWithTooltip
                      label="평균"
                      tooltip={avgTooltip}
                      sortIndicator={getSortIndicator('stock_avg')}
                      onSort={() => handleSort('stock_avg')}
                    />
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200 hover:bg-slate-100">
                    <HeaderWithTooltip
                      label="차이"
                      tooltip="종가 - 평균"
                      sortIndicator={getSortIndicator('diff_avg')}
                      onSort={() => handleSort('diff_avg')}
                    />
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200 hover:bg-slate-100">
                    <HeaderWithTooltip
                      label="Rate"
                      tooltip="((종가 / 평균) - 1) * 100"
                      sortIndicator={getSortIndicator('rate')}
                      onSort={() => handleSort('rate')}
                    />
                  </th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200">Target(85%)</th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200">Target(89%)</th>
                  <th className="py-2.5 px-3 text-center border-r border-slate-200">Target</th>
                  <th
                    onClick={() => handleSort('dvd_rate_02')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    배당(%)-2{getSortIndicator('dvd_rate_02')}
                  </th>
                  <th
                    onClick={() => handleSort('dvd_rate_03')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    배당(%)-3{getSortIndicator('dvd_rate_03')}
                  </th>
                  <th
                    onClick={() => handleSort('dvd_amt_01')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    배당(금액)-1{getSortIndicator('dvd_amt_01')}
                  </th>
                  <th
                    onClick={() => handleSort('dvd_amt_02')}
                    className="py-2.5 px-3 text-center border-r border-slate-200 cursor-pointer hover:bg-slate-100 select-none"
                  >
                    배당(금액)-2{getSortIndicator('dvd_amt_02')}
                  </th>
                  <th
                    onClick={() => handleSort('dvd_amt_03')}
                    className="py-2.5 px-3 text-center cursor-pointer hover:bg-slate-100 select-none"
                  >
                    배당(금액)-3{getSortIndicator('dvd_amt_03')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {sortedStockData.length === 0 ? (
                  <tr>
                    <td colSpan={visibleColumnCount} className="py-10 text-center text-slate-400">
                      {isStockLoading
                        ? '종목 집계 데이터를 조회 중입니다...'
                        : errorMsg || '조회된 종목 데이터가 없습니다.'}
                    </td>
                  </tr>
                ) : (
                  sortedStockData.map((row, idx) => {
                    const rateHighlightStyle = getRateHighlightStyle(row.rate);
                    const dvdRateAvgStyle = getDvdRateAvgStyle(row.dvd_rate_avg);
                    const rowCode = row.stock_code.trim();
                    const isRowLoading = Boolean(loadingRowCodes[rowCode]);
                    const hasRowTarget = row.target_price !== null;
                    const rowIsKospi = isKospi(rowCode);

                    return (
                      <tr key={`${row.stock_code}-${idx}`} className="hover:bg-blue-50/40 transition-colors">
                        <td className="py-2 px-3 text-center text-xs text-slate-500 font-mono border-r border-slate-100">
                          {row.stock_info}
                        </td>
                        <td className="py-2 px-3 text-center border-r border-slate-100">
                          {rowIsKospi ? (
                            <span className="text-slate-300">-</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRefreshRowWithTarget(rowCode)}
                              disabled={isRowLoading}
                              title={`${row.stock_name} 전체 지표 + 목표주가 새로고침`}
                              aria-label={`${row.stock_name} 전체 지표 + 목표주가 새로고침`}
                              className={`inline-flex items-center justify-center w-6 h-6 rounded-md border transition-colors cursor-pointer disabled:opacity-60 ${
                                hasRowTarget
                                  ? 'border-blue-200 bg-blue-50 text-[#0066e6] hover:bg-blue-100'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-[#0066e6]'
                              }`}
                            >
                              {isRowLoading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RotateCw className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </td>
                        {!isReadOnly && (
                          <td className="py-2 px-3 text-center font-semibold text-slate-900 border-r border-slate-100">
                            {row.stock_yn}
                          </td>
                        )}
                        <td
                          title={`${row.stock_code} (클릭 시 네이버 증권 시세 팝업)`}
                          style={rateHighlightStyle}
                          onClick={() => handleOpenNaverStockPopup(row.stock_code)}
                          className="py-2 px-3 font-semibold hover:underline cursor-pointer border-r border-slate-100"
                        >
                          {row.stock_name}
                        </td>
                        <td
                          style={dvdRateAvgStyle}
                          className="py-2 px-3 text-right text-slate-700 border-r border-slate-100"
                        >
                          {formatNumber(row.dvd_rate_avg, 2)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.dvd_rate_01, 2)}
                        </td>
                        <td className="py-2 px-3 text-right font-medium text-slate-900 border-r border-slate-100">
                          {formatClosePrice(row.last_price, row.stock_code)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.today_stock_avg, 2)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right border-r border-slate-100 ${getNegativeRedClass(row.diff_50)}`}
                        >
                          {formatClosePrice(row.diff_50, row.stock_code)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.stock_avg, 2)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right border-r border-slate-100 ${getNegativeRedClass(row.diff_avg)}`}
                        >
                          {formatClosePrice(row.diff_avg, row.stock_code)}
                        </td>
                        <td
                          style={rateHighlightStyle}
                          className="py-2 px-3 text-right border-r border-slate-100"
                        >
                          {formatNumber(row.rate, 2)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatClosePrice(row.target_price_85, row.stock_code)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatClosePrice(row.target_price_89, row.stock_code)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 font-medium border-r border-slate-100">
                          {formatClosePrice(row.target_price, row.stock_code)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.dvd_rate_02, 2)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.dvd_rate_03, 2)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.dvd_amt_01, 0)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700 border-r border-slate-100">
                          {formatNumber(row.dvd_amt_02, 0)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-700">
                          {formatNumber(row.dvd_amt_03, 0)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

        </div>
      </main>
    </div>
  );
}