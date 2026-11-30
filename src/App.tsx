import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import Calendar from './components/Calendar';
import { DefaultTheme } from 'styled-components';
import RoleInput from './components/RoleInput';
import NameInput from './components/NameInput';
import RoleAssignment from './components/RoleAssignment';
import UnavailableDates from './components/UnavailableDates';
import RotationTable from './components/RotationTable';
import RandomAssignButton from './components/RandomAssignButton';
import ExcelDownloadButton from './components/ExcelDownloadButton';
import { autoAssign } from './utils/rotation';
// xlsx-js-style: xlsx와 API가 같고, 셀 스타일(배경색 등)을 파일에 저장할 수 있음
const XLSX = require('xlsx-js-style');

// HSL → 'RRGGBB' 헥스 문자열
const hslToHex = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `${f(0)}${f(8)}${f(4)}`.toUpperCase();
};

type NameColor = { fill: string; font: string };

// 엑셀 기본 색감에 맞춘 20색. 대부분 연한 색(검은 글자)이고, 몇 개는 진한 색(흰 글자)이라
// 색상뿐 아니라 밝기 차이로도 구분됨.
const DISTINCT_COLORS: NameColor[] = [
  // 연한 색 + 검은 글자
  { fill: 'DCE6F1', font: '000000' }, // 연파랑
  { fill: 'FCD5B4', font: '000000' }, // 살구
  { fill: 'F2DCDB', font: '000000' }, // 연분홍
  { fill: 'D9D9D9', font: '000000' }, // 회색
  { fill: 'D8E4BC', font: '000000' }, // 연올리브
  { fill: '92CDDC', font: '000000' }, // 청록
  { fill: 'FFCCFF', font: '000000' }, // 핑크
  { fill: '99FFCC', font: '000000' }, // 민트
  { fill: 'B1A0C7', font: '000000' }, // 연보라
  { fill: 'FFFF99', font: '000000' }, // 연노랑
  { fill: '95B3D7', font: '000000' }, // 중간 파랑
  { fill: 'FFC000', font: '000000' }, // 황금색
  // 진한 색 + 흰 글자
  { fill: '538DD5', font: 'FFFFFF' }, // 파랑
  { fill: 'E26B0A', font: 'FFFFFF' }, // 주황
  { fill: '000000', font: 'FFFFFF' }, // 검정
  { fill: '76933C', font: 'FFFFFF' }, // 초록
  { fill: '963634', font: 'FFFFFF' }, // 적갈색
  { fill: '60497A', font: 'FFFFFF' }, // 보라
  { fill: '31869B', font: 'FFFFFF' }, // 진청록
  { fill: 'C00000', font: 'FFFFFF' }, // 빨강
];

// 사람마다 랜덤 색상 배정. 팔레트 순서를 매번 섞어서 한 사람당 하나씩 나눠 줌.
// 20명이 넘으면 나머지 사람은 색상환을 돌려 가며 만든 색을 씀.
const makeNameColors = (names: string[]) => {
  const palette = [...DISTINCT_COLORS];
  for (let i = palette.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [palette[i], palette[j]] = [palette[j], palette[i]];
  }
  const colors: Record<string, NameColor> = {};
  const startHue = Math.random() * 360;
  names.forEach((name, i) => {
    colors[name] =
      palette[i] ?? { fill: hslToHex((startHue + i * 137.508) % 360, 0.7, 0.75), font: '000000' };
  });
  return colors;
};

const Container = styled.div<{ theme: DefaultTheme }>`
  min-height: 100vh;
  background: ${({ theme }) => theme.colors.background};
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 0;

  @media (max-width: 600px) {
    padding: 16px 0;
  }
`;

const Card = styled.div<{ theme: DefaultTheme }>`
  background: ${({ theme }) => theme.colors.card};
  border-radius: 24px;
  box-shadow: 0 4px 32px rgba(0,0,0,0.25);
  padding: 40px 48px;
  min-width: 900px;
  max-width: 1200px;
  margin-bottom: 32px;

  @media (max-width: 900px) {
    min-width: 0;
    max-width: 100vw;
    padding: 32px 8px;
  }
  @media (max-width: 600px) {
    padding: 16px 2vw;
    width: 98vw;
    min-width: 0;
    max-width: 100vw;
  }
`;

const Title = styled.h1<{ theme: DefaultTheme }>`
  color: ${({ theme }) => theme.colors.primary};
  text-align: center;
  margin-bottom: 16px;
`;

const Guide = styled.h4<{ theme: DefaultTheme }>`
  color: ${({ theme }) => theme.colors.text};
  text-align: center;
  margin-bottom: 16px;
`;

const Footer = styled.footer`
  width: 100%;
  text-align: center;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 1rem;
  margin-top: 48px;
  margin-bottom: 16px;
`;

const StyledCalendar = styled(Calendar)`
  width: 100%;
  max-width: 400px;
  min-width: 0;
  overflow-x: auto;
  @media (max-width: 500px) {
    max-width: 98vw;
    font-size: 0.9rem;
    padding: 8px;
  }
`;

const loadJSON = <T,>(key: string, fallback: T): T => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
};

const App: React.FC = () => {
  // 로컬스토리지에서 날짜 관련 값 복원 (ISO 문자열 → Date)
  const [selectedDates, setSelectedDates] = useState<Date[]>(() =>
    loadJSON<string[]>('selectedDates', []).map(s => new Date(s))
  );
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const saved = localStorage.getItem('currentMonth');
    return saved ? new Date(saved) : new Date();
  });

  // 역할/이름 입력값
  const [roleInput, setRoleInput] = useState('');
  const [nameInput, setNameInput] = useState('');

  // 역할/이름 배열
  const roles = roleInput.split(',').map(r => r.trim()).filter(Boolean);
  const names = nameInput.split(',').map(n => n.trim()).filter(Boolean);

  const [assignments, setAssignments] = useState<{ [name: string]: string[] }>({});
  const [unavailable, setUnavailable] = useState<{ [name: string]: Date[] }>(() => {
    const saved = loadJSON<{ [name: string]: string[] }>('unavailable', {});
    const restored: { [name: string]: Date[] } = {};
    Object.entries(saved).forEach(([name, dates]) => {
      restored[name] = dates.map(s => new Date(s));
    });
    return restored;
  });
  const [rotationTable, setRotationTable] = useState<{ [date: string]: { [role: string]: string } }>({});

  // --- 로컬스토리지에서 불러오기 ---
  useEffect(() => {
    const savedRoleInput = localStorage.getItem('roleInput');
    const savedNameInput = localStorage.getItem('nameInput');
    if (savedRoleInput) setRoleInput(savedRoleInput);
    if (savedNameInput) setNameInput(savedNameInput);
  }, []);

  useEffect(() => {
    const savedAssignments = localStorage.getItem('assignments');
    const savedNameInput = localStorage.getItem('nameInput');
    if (savedAssignments && savedNameInput) {
      const parsedNames = savedNameInput.split(',').map(n => n.trim()).filter(Boolean);
      if (parsedNames.length > 0) {
        setAssignments(JSON.parse(savedAssignments));
      }
    }
  }, []);

  // --- 값이 바뀔 때마다 저장 ---
  useEffect(() => {
    localStorage.setItem('roleInput', roleInput);
  }, [roleInput]);
  useEffect(() => {
    localStorage.setItem('nameInput', nameInput);
  }, [nameInput]);
  useEffect(() => {
    localStorage.setItem('assignments', JSON.stringify(assignments));
  }, [assignments]);
  useEffect(() => {
    localStorage.setItem('selectedDates', JSON.stringify(selectedDates.map(d => d.toISOString())));
  }, [selectedDates]);
  useEffect(() => {
    localStorage.setItem('currentMonth', currentMonth.toISOString());
  }, [currentMonth]);
  useEffect(() => {
    const serialized: { [name: string]: string[] } = {};
    Object.entries(unavailable).forEach(([name, dates]) => {
      serialized[name] = dates.map(d => d.toISOString());
    });
    localStorage.setItem('unavailable', JSON.stringify(serialized));
  }, [unavailable]);

  const handleRoleAssign = (name: string, roles: string[]) => {
    setAssignments(prev => ({ ...prev, [name]: roles }));
  };

  const handleUnavailable = (name: string, dates: Date[]) => {
    setUnavailable(prev => ({ ...prev, [name]: dates }));
  };

  const handleTableChange = (dateStr: string, role: string, name: string) => {
    setRotationTable(prev => ({
      ...prev,
      [dateStr]: { ...prev[dateStr], [role]: name }
    }));
  };

  const canAutoAssign = () => {
    if (selectedDates.length === 0) {
      alert('캘린더에서 날짜를 먼저 선택해 주세요.');
      return false;
    }
    if (roles.length === 0 || names.length === 0) {
      alert('역할과 이름을 모두 입력해 주세요.');
      return false;
    }
    const hasRoleAssignment = names.some(name => assignments[name] && assignments[name].length > 0);
    if (!hasRoleAssignment) {
      alert('역할담당에서 최소 한 명 이상 역할을 지정해 주세요.');
      return false;
    }
    return true;
  };

  const runAutoAssign = (keepExisting: boolean) => {
    if (!canAutoAssign()) return;
    const newTable = autoAssign(
      selectedDates,
      roles,
      { names, assignments, unavailable },
      rotationTable,
      keepExisting
    );
    setRotationTable(newTable);

    const emptyCount = Object.values(newTable).reduce(
      (sum, row) => sum + roles.filter(r => !row[r]).length,
      0
    );
    if (emptyCount > 0) {
      alert(`가능한 담당자가 없어 비어 있는 칸이 ${emptyCount}개 있어요. 역할담당이나 불가능한 날짜를 확인해 주세요.`);
    }
  };

  // 수동 배정은 유지하고 빈 칸만 채움
  const handleAutoFill = () => runAutoAssign(true);
  // 전부 새로 배정
  const handleRandomAssign = () => runAutoAssign(false);
  const handleReset = () => {
    if (window.confirm('배정표를 모두 비울까요?')) setRotationTable({});
  };

  const handleExcelDownload = () => {
    if (selectedDates.length === 0) {
      alert('캘린더에서 날짜를 먼저 선택해 주세요.');
      return;
    }
    // 로테이션 표에 한 명도 배정되지 않은 경우 체크
    const hasAnyAssignment = Object.values(rotationTable).some(dateObj =>
      Object.values(dateObj).some(name => name && name.trim() !== '')
    );
    if (!hasAnyAssignment) {
      alert('로테이션 배정표에 한 명 이상 배정되어야 다운로드할 수 있습니다.');
      return;
    }
    // 헤더: 날짜(가로) 배열
    const sortedDates = [...selectedDates].sort((a, b) => a.getTime() - b.getTime());
    const dateHeaders = sortedDates.map(date =>
      date.toLocaleDateString('ko-KR', { month: '2-digit', day: '2-digit', weekday: 'short' })
    );

    // 데이터: 역할별로 이름을 매칭
    const data = roles.map(role => {
      const row: any = { 역할: role };
      sortedDates.forEach(date => {
        const dateStr = date.toISOString();
        row[date.toLocaleDateString('ko-KR', { month: '2-digit', day: '2-digit', weekday: 'short' })] =
          rotationTable[dateStr]?.[role] || '';
      });
      return row;
    });

    // 시트 생성
    const ws = XLSX.utils.json_to_sheet(data, { header: ['역할', ...dateHeaders] });

    // 같은 이름 셀에는 같은 배경색 (헤더 행과 '역할' 열은 제외)
    const assignedNames = new Set<string>();
    data.forEach(row =>
      dateHeaders.forEach(h => {
        const name = String(row[h] ?? '').trim();
        if (name) assignedNames.add(name);
      })
    );
    const nameColors = makeNameColors(Array.from(assignedNames));
    // 표 전체: 얇은 테두리 + 가운데 정렬. 이름 칸(헤더 행·역할 열 제외)에는 사람별 색.
    const thin = { style: 'thin', color: { rgb: '000000' } };
    const border = { top: thin, bottom: thin, left: thin, right: thin };
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        if (!ws[addr]) ws[addr] = { t: 's', v: '' }; // 빈 칸에도 테두리가 그려지도록
        const cell = ws[addr];
        const name = String(cell.v ?? '').trim();
        const color = r > 0 && c > 0 ? nameColors[name] : undefined;
        cell.s = {
          border,
          alignment: { horizontal: 'center', vertical: 'center' },
          font: { name: '맑은 고딕', sz: 11, color: { rgb: color?.font ?? '000000' } },
          ...(color && { fill: { patternType: 'solid', fgColor: { rgb: color.fill } } }),
        };
      }
    }
    // 열 너비: 역할 열은 좁게, 날짜 열은 넓게
    ws['!cols'] = [{ wch: 8 }, ...dateHeaders.map(() => ({ wch: 14 }))];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '로테이션표');

    // 파일 저장
    // 예: 2026_멀티팀_11월_로테이션.xlsx (저장하는 시점의 년/월)
    const now = new Date();
    XLSX.writeFile(wb, `${now.getFullYear()}_멀티팀_${now.getMonth() + 1}월_로테이션.xlsx`);
  };

  return (
    <>
      <Container>
        <Card>
          <Title>📸 멀티팀 로테이션 스케줄러 📸</Title>
          <Guide> 👇🏻 배정 날짜를 아래에서 선택해주세요.</Guide>
          <StyledCalendar
            selectedDates={selectedDates}
            setSelectedDates={setSelectedDates}
            currentMonth={currentMonth}
            setCurrentMonth={setCurrentMonth}
          />
        </Card>
        <Card>
          <RoleInput value={roleInput} onChange={setRoleInput} />
          <NameInput value={nameInput} onChange={setNameInput} />
          <RoleAssignment
            names={names}
            roles={roles}
            assignments={assignments}
            onChange={handleRoleAssign}
          />
          <UnavailableDates
            names={names}
            dates={selectedDates}
            unavailable={unavailable}
            onChange={handleUnavailable}
          />
        </Card>
        <Card>
          <RotationTable
            dates={selectedDates}
            roles={roles}
            assignments={assignments}
            unavailable={unavailable}
            table={rotationTable}
            names={names}
            onChange={handleTableChange}
            randomButton={
              <>
                <RandomAssignButton variant="ghost" label="초기화" onClick={handleReset} />
                <RandomAssignButton
                  variant="ghost"
                  label="빈 칸 자동 배정"
                  title="수동으로 지정한 칸은 그대로 두고 빈 칸만 채워요"
                  onClick={handleAutoFill}
                />
                <RandomAssignButton
                  label="전체 랜덤 배치"
                  title="모든 칸을 새로 배정해요"
                  onClick={handleRandomAssign}
                />
                <ExcelDownloadButton onClick={handleExcelDownload} />
              </>
            }
          />
        </Card>
      </Container>
      <Footer>
        <p>© 2025 베다니교회 청년부 젊은백성</p>
        <p>@bethany.100cast by 멀티팀 All rights reserved. v1.0.0</p>
      </Footer>
    </>
  );
};

export default App;
