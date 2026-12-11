import { useState, useMemo, useEffect, useCallback } from 'react';
import { Save, ChevronDown, ArrowUpDown, ArrowUp, ArrowDown, Loader2 } from 'lucide-react';
import { API_BASE_URL } from '../config/api';

interface StockItem {
  sort: number;
  code: string;
  name: string;
  regNo: string;
  divFilter: string;
  hold: boolean;
}

interface DividendDetailItem {
  recordDate: string;
  payDate: string;
  payAmount: string;
  changeDate: string;
  initialChangeDate: string;
}

interface StockDayContentProps {
  isGuest?: boolean;
}

type SortKey = keyof StockItem;

export default function StockDayContent({ isGuest = false }: StockDayContentProps) {
  const [selectedRowKey, setSelectedRowKey] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isDivLoading, setIsDivLoading] = useState<boolean>(false);
  const [isSavingDivYear, setIsSavingDivYear] = useState<boolean>(false);
  // 초기값 null: 헤더 클릭 전까지는 JSON 데이터 순서 그대로 표시
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'asc' | 'desc' } | null>(null);

  // 초기값 빈 배열
  const [stockList, setStockList] = useState<StockItem[]>([]);
  const [dividendDetailList, setDividendDetailList] = useState<DividendDetailItem[]>([]);

  const selectedStock = useMemo(() => {
    const found = stockList.find((_, idx) => `${_.code}-${idx}` === selectedRowKey);
    return found ?? stockList[0] ?? null;
  }, [stockList, selectedRowKey]);

  // 우측 배당 상세 내역 조회 함수
  const fetchDividendDetail = useCallback(async (stockItem: StockItem) => {
    setIsDivLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/dvds/dvdmt`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          stock_code: stockItem.code,
          code: stockItem.code,
          name: stockItem.name,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      const rawDivList: any[] = Array.isArray(data)
        ? data
        : (data.data ?? data.items ?? data.dvds ?? data.list ?? []);

      const mappedDivList: DividendDetailItem[] = rawDivList.map((div: any) => {
        const stdYear = div.dvd_std_year != null ? String(div.dvd_std_year) : '';
        return {
          recordDate: String(div.dvd_std_day ?? ''),
          payDate: String(div.dvd_pay_day ?? ''),
          payAmount:
            div.dvd_amt !== null && div.dvd_amt !== undefined
              ? Number(div.dvd_amt).toLocaleString('ko-KR')
              : '',
          changeDate: stdYear,
          initialChangeDate: stdYear,
        };
      });

      setDividendDetailList(mappedDivList);
    } catch (error) {
      console.error('배당 상세 내역 조회 실패:', error);
      setDividendDetailList([]);
    } finally {
      setIsDivLoading(false);
    }
  }, []);

  // 우측 배당기준년 수정사항 저장 (/api/dvds/dvdmt-year)
  const handleSaveDividendYears = async () => {
    if (isGuest || isSavingDivYear) return;

    if (!selectedStock?.code) {
      alert('선택된 종목이 없습니다.');
      return;
    }

    const modifiedItems = dividendDetailList.filter(
      (div) => div.changeDate !== div.initialChangeDate
    );

    if (modifiedItems.length === 0) {
      alert('수정된 배당기준년이 없습니다.');
      return;
    }

    setIsSavingDivYear(true);
    try {
      await Promise.all(
        modifiedItems.map(async (div) => {
          const response = await fetch(`${API_BASE_URL}/api/dvds/dvdmt-year`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              stock_code: selectedStock.code,
              dvd_std_day: div.recordDate.replace(/-/g, '').trim(),
              dvd_std_year: div.changeDate.trim(),
            }),
          });

          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
        })
      );

      setDividendDetailList((prev) =>
        prev.map((div) => ({
          ...div,
          initialChangeDate: div.changeDate,
        }))
      );
      alert('배당기준년이 저장되었습니다.');
    } catch (error) {
      console.error('배당기준년 저장 실패:', error);
      alert('배당기준년 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSavingDivYear(false);
    }
  };

  // 왼쪽 그리드 조회 함수 (JSON 내려온 순서 그대로 반영)
  const handleSearch = useCallback(async (keywordOverride?: string) => {
    setIsLoading(true);
    setSortConfig(null);
    try {
      const currentKeyword = (keywordOverride !== undefined ? keywordOverride : searchKeyword).trim();

      const response = await fetch(`${API_BASE_URL}/api/stocks/stockmt-std`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          keyword: currentKeyword,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      const rawList: any[] = Array.isArray(data) ? data : (data.data ?? data.items ?? data.stocks ?? []);

      const mappedList: StockItem[] = rawList.map((item: any) => ({
        sort: Number(item.sort ?? 0),
        code: String(
          item.code ??
            item.stock_code ??
            item.stockCode ??
            item.stock_cd ??
            item.isu_cd ??
            item.ticker ??
            ''
        ),
        name: String(
          item.name ??
            item.stock_name ??
            item.stockName ??
            item.stock_nm ??
            item.isu_nm ??
            item.kor_abbr ??
            ''
        ),
        regNo: String(
          item.regNo ??
            item.reg_no ??
            item.corp_no ??
            item.corpNo ??
            item.corp_reg_no ??
            '-'
        ),
        divFilter: String(item.kcd_nm ?? ''),
        hold: String(item.stock_yn ?? '').trim().toUpperCase() === 'Y',
      }));

      const lowerKeyword = currentKeyword.toLowerCase();
      const filteredList = lowerKeyword
        ? mappedList.filter(
            (item) =>
              item.code.toLowerCase().includes(lowerKeyword) ||
              item.name.toLowerCase().includes(lowerKeyword)
          )
        : mappedList;

      setStockList(filteredList);

      if (filteredList.length > 0) {
        const firstRowKey = `${filteredList[0].code}-0`;
        setSelectedRowKey(firstRowKey);
        fetchDividendDetail(filteredList[0]);
      } else {
        setSelectedRowKey('');
        setDividendDetailList([]);
      }
    } catch (error) {
      console.error('종목 데이터 조회 실패:', error);
      alert('데이터를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [searchKeyword, fetchDividendDetail]);

  // 처음 이 페이지에 들어오면 왼쪽 그리드 자동 조회
  useEffect(() => {
    handleSearch('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 왼쪽 행 클릭 핸들러
  const handleRowClick = (item: StockItem, rowKey: string) => {
    setSelectedRowKey(rowKey);
    fetchDividendDetail(item);
  };

  // 우측 배당기준년 수정 핸들러 (게스트일 때는 변경 불가)
  const handleChangeYear = (rowIndex: number, value: string) => {
    if (isGuest) return;
    setDividendDetailList((prev) =>
      prev.map((item, idx) =>
        idx === rowIndex ? { ...item, changeDate: value } : item
      )
    );
  };

  // 헤더 클릭 시 정렬 토글 (오름차순 -> 내림차순 -> 해제)
  const handleSort = (key: SortKey) => {
    setSortConfig((prev) => {
      if (prev && prev.key === key) {
        if (prev.direction === 'asc') return { key, direction: 'desc' };
        return null;
      }
      return { key, direction: 'asc' };
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-60 group-hover:opacity-100 shrink-0" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const displayedStockList = useMemo(() => {
    const withKey = stockList.map((item, idx) => ({
      item,
      rowKey: `${item.code}-${idx}`,
    }));

    if (!sortConfig) return withKey;

    return [...withKey].sort((a, b) => {
      const aVal = a.item[sortConfig.key];
      const bVal = b.item[sortConfig.key];

      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
      }

      if (typeof aVal === 'boolean' && typeof bVal === 'boolean') {
        if (aVal === bVal) return 0;
        const result = aVal ? -1 : 1;
        return sortConfig.direction === 'asc' ? result : -result;
      }

      const strA = String(aVal ?? '');
      const strB = String(bVal ?? '');
      const comparison = strA.localeCompare(strB, 'ko', { numeric: true });
      return sortConfig.direction === 'asc' ? comparison : -comparison;
    });
  }, [stockList, sortConfig]);

  return (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-white">
      {/* 상단 검색 및 액션 버튼 컨트롤 바 */}
      <div className="px-6 py-3 border-b border-slate-200 flex items-center justify-between flex-wrap gap-4 text-xs bg-white shrink-0">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">생성기간</span>
            <div className="flex items-center gap-2 border border-slate-300 rounded px-2.5 py-1 bg-white shadow-2xs">
              <span>2026/01</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <span>~</span>
            <div className="flex items-center gap-2 border border-slate-300 rounded px-2.5 py-1 bg-white shadow-2xs">
              <span>2026/10</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>

          {!isGuest && (
            <div className="flex items-center gap-2">
              <button className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                생성
              </button>
              <button className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                50일선 생성
              </button>
              <button className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                배당 데이터 생성
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 좌우 분할 그리드 메인 영역 */}
      <div className="flex-1 flex gap-4 p-3 overflow-hidden bg-[#f1f5f9]">
        {/* 좌측 종목 리스트 그리드 영역 */}
        <div className="flex-1 flex flex-col border border-slate-300 rounded-md overflow-hidden bg-white">
          {/* 좌측 상단 바 */}
          <div className="h-12 px-4 bg-[#f8fafc] border-b border-slate-300 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700">종목코드/명</span>
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="코드 또는 종목명 입력"
                className="border border-slate-300 rounded px-3 py-1.5 w-48 bg-white focus:outline-none focus:border-blue-500 shadow-2xs text-xs"
              />
              <button
                onClick={() => handleSearch()}
                disabled={isLoading}
                className="bg-[#0066e6] hover:bg-[#0055c2] disabled:bg-blue-400 text-white text-xs font-semibold px-4 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                조회
              </button>
            </div>

            {!isGuest && (
              <button className="bg-[#0066e6] hover:bg-[#0055c2] text-white text-xs font-semibold px-5 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5 text-white" /> 저장
              </button>
            )}
          </div>

          {/* 테이블 본문 */}
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#f1f5f9] text-slate-700 font-semibold border-b border-slate-300 select-none">
                <tr className="h-8">
                  <th className="h-8 px-2.5 w-10 text-center border-r border-slate-300">
                    <input type="checkbox" defaultChecked className="rounded border-slate-300 w-3.5 h-3.5 text-blue-600 align-middle" />
                  </th>
                  <th
                    onClick={() => handleSort('sort')}
                    className="h-8 px-3 text-center border-r border-slate-300 w-16 cursor-pointer hover:bg-slate-200/70 transition-colors group"
                  >
                    <div className="flex items-center justify-center gap-1 leading-none">
                      <span>Sort</span>
                      {renderSortIcon('sort')}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('code')}
                    className="h-8 px-3 text-center border-r border-slate-300 w-24 cursor-pointer hover:bg-slate-200/70 transition-colors group"
                  >
                    <div className="flex items-center justify-center gap-1 leading-none">
                      <span>종목코드</span>
                      {renderSortIcon('code')}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('name')}
                    className="h-8 px-3 text-center border-r border-slate-300 cursor-pointer hover:bg-slate-200/70 transition-colors group"
                  >
                    <div className="flex items-center justify-center gap-1 leading-none">
                      <span>종목명</span>
                      {renderSortIcon('name')}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('regNo')}
                    className="h-8 px-3 text-center border-r border-slate-300 w-36 cursor-pointer hover:bg-slate-200/70 transition-colors group"
                  >
                    <div className="flex items-center justify-center gap-1 leading-none">
                      <span>법인번호</span>
                      {renderSortIcon('regNo')}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('divFilter')}
                    className="h-8 px-3 text-center border-r border-slate-300 w-28 cursor-pointer hover:bg-slate-200/70 transition-colors group"
                  >
                    <div className="flex items-center justify-center gap-1 leading-none">
                      <span>배당필터</span>
                      {renderSortIcon('divFilter')}
                    </div>
                  </th>
                  {!isGuest && (
                    <th
                      onClick={() => handleSort('hold')}
                      className="h-8 px-3 text-center w-16 cursor-pointer hover:bg-slate-200/70 transition-colors group"
                    >
                      <div className="flex items-center justify-center gap-1 leading-none">
                        <span>보유</span>
                        {renderSortIcon('hold')}
                      </div>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {displayedStockList.length === 0 ? (
                  <tr>
                    <td colSpan={isGuest ? 6 : 7} className="py-10 text-center text-slate-400">
                      {isLoading ? '조회 중입니다...' : '조회된 종목 데이터가 없습니다.'}
                    </td>
                  </tr>
                ) : (
                  displayedStockList.map(({ item, rowKey }) => {
                    const isSelected = selectedRowKey === rowKey;
                    return (
                      <tr
                        key={rowKey}
                        onClick={() => handleRowClick(item, rowKey)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-100/70' : 'hover:bg-blue-50/40'
                        }`}
                      >
                        <td className="py-1.5 px-2.5 text-center border-r border-slate-200" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={item.hold} readOnly className="rounded border-slate-300 w-3.5 h-3.5 text-blue-600" />
                        </td>
                        <td className="py-1.5 px-3 text-center text-slate-700 border-r border-slate-200">{item.sort}</td>
                        <td className="py-1.5 px-3 text-center font-mono font-medium text-blue-600 border-r border-slate-200">{item.code}</td>
                        <td className="py-1.5 px-3 text-slate-900 border-r border-slate-200 font-medium">{item.name}</td>
                        <td className="py-1.5 px-3 text-center font-mono text-slate-700 border-r border-slate-200">{item.regNo}</td>
                        <td className="py-1.5 px-3 text-center text-slate-700 border-r border-slate-200">{item.divFilter}</td>
                        {!isGuest && (
                          <td className="py-1.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" checked={item.hold} readOnly className="rounded border-slate-300 text-blue-600 w-3.5 h-3.5" />
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 우측 배당 상세 내역 그리드 영역 */}
        <div className="w-130 flex flex-col border border-slate-300 rounded-md overflow-hidden bg-white">
          {/* 우측 상단 저장 버튼 바 */}
          <div className="h-12 px-4 bg-[#f8fafc] border-b border-slate-300 flex items-center justify-end shrink-0">
            {!isGuest && (
              <button
                type="button"
                onClick={handleSaveDividendYears}
                disabled={isSavingDivYear}
                className="bg-[#0066e6] hover:bg-[#0055c2] disabled:bg-blue-400 text-white text-xs font-semibold px-5 py-1.5 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                {isSavingDivYear ? (
                  <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5 text-white" />
                )}
                저장
              </button>
            )}
          </div>

          {/* 테이블 본문 */}
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#f1f5f9] text-slate-700 font-semibold border-b border-slate-300">
                <tr className="h-8">
                  <th className="h-8 px-3 text-center border-r border-slate-300 w-28 leading-none">배당기준일</th>
                  <th className="h-8 px-3 text-center border-r border-slate-300 w-28 leading-none">배당지급일</th>
                  <th className="h-8 px-3 text-center border-r border-slate-300 w-28 leading-none">배당지급액</th>
                  <th className="h-8 px-3 text-center leading-none">배당기준년</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {dividendDetailList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-400">
                      {isDivLoading ? '배당 내역을 조회 중입니다...' : '배당 내역이 없습니다.'}
                    </td>
                  </tr>
                ) : (
                  dividendDetailList.map((div, idx) => {
                    const isFirstRow = idx === 0;
                    const isModified = div.changeDate !== div.initialChangeDate;
                    return (
                      <tr key={idx} className={`transition-colors ${isFirstRow ? 'bg-blue-50/80 font-medium' : 'hover:bg-blue-50/40'}`}>
                        <td className={`py-1.5 px-3 text-center border-r border-slate-200 ${isFirstRow ? 'text-blue-700 font-semibold bg-blue-200/50' : 'text-slate-800'}`}>
                          {div.recordDate}
                        </td>
                        <td className="py-1.5 px-3 text-center text-slate-800 border-r border-slate-200">{div.payDate}</td>
                        <td className="py-1.5 px-3 text-right font-medium text-slate-900 border-r border-slate-200">{div.payAmount}</td>
                        <td className="py-1 px-2 text-center">
                          <input
                            type="text"
                            value={div.changeDate}
                            disabled={isGuest}
                            readOnly={isGuest}
                            onChange={(e) => handleChangeYear(idx, e.target.value)}
                            className={`w-full text-center text-[12px] bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-white rounded px-1.5 py-0.5 focus:outline-none disabled:hover:border-transparent disabled:cursor-default ${
                              isModified
                                ? 'text-red-600 font-semibold'
                                : isGuest
                                ? 'text-slate-500'
                                : 'text-slate-800'
                            }`}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}