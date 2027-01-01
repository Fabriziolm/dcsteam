"use client";

import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { limaDate } from "../lib/worker-pay-period";

const currentYear = () => Number(limaDate().slice(0, 4));
const ReportingYearContext = createContext({ year: currentYear(), setYear: (_year: number) => {} });

export function ReportingYearProvider({ children }: { children: ReactNode }) {
  const [year, setYear] = useState(currentYear);
  useEffect(() => {
    const restore = () => {
      const now = currentYear();
      const saved = Number(localStorage.getItem(`dcs_reporting_year_${now}`));
      setYear(saved >= 2023 && saved <= Math.max(now, 2027) ? saved : now);
    };
    restore();
    window.addEventListener("focus", restore);
    return () => window.removeEventListener("focus", restore);
  }, []);
  const update = (next: number) => {
    setYear(next);
    localStorage.setItem(`dcs_reporting_year_${currentYear()}`, String(next));
  };
  return <ReportingYearContext.Provider value={{ year, setYear: update }}>{children}</ReportingYearContext.Provider>;
}

export function useReportingYear(){return useContext(ReportingYearContext)}
export function yearRange(year:number){return {start:`${year}-01-01`,end:`${year}-12-31`}}

export function ReportingYearPicker(){
  const {year,setYear}=useReportingYear();
  const latest = Math.max(2027, currentYear());
  const years = Array.from({ length: latest - 2022 }, (_, index) => latest - index);
  return <label className="year-picker"><span>Año</span><select value={year} onChange={event=>setYear(Number(event.target.value))}>{years.map(value=><option key={value}>{value}</option>)}</select></label>;
}
