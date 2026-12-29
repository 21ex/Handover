import { useEffect, useRef, useState } from "react";
import { getExtra, setExtra } from "./db.ts";

/** Like useState, for half-finished text: it survives Back, a reload and a crash. Pass null to clear it. */
export function useKept<T>(key: string, empty: T): [T, (next: T | null) => void] {
  const [value, setValue] = useState(empty);
  const touched = useRef(false);
  useEffect(() => {
    void getExtra<T>(key).then((had) => had !== undefined && !touched.current && setValue(had));
  }, [key]);
  return [value, (next) => {
    touched.current = true;
    setValue(next ?? empty);
    void setExtra(key, next).catch(() => {});
  }];
}
