"use client";

import { useEffect } from "react";

export type AlertRecord = { kind: "service" | "billable" | "invoice" | "finding" | "expense"; id: string; date?: string };
export const alertRecordsChanged = "dcs:alert-records-changed";

export function refreshAlertRecords() {
  window.dispatchEvent(new Event(alertRecordsChanged));
}

export function useAlertRecordFocus(recordId: string | undefined, loading: boolean) {
  useEffect(() => {
    if (loading || !recordId) return;
    const frame = requestAnimationFrame(() => {
      const record = document.getElementById(`alert-record-${recordId}`);
      if (!record) return;
      const route = record.closest("details");
      if (route) route.open = true;
      record.focus({ preventScroll: true });
      record.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, recordId]);
}
