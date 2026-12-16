import { create } from "zustand";

/** A saved-with-warnings message to show at the top of the package type edit page. */
export type PackageTypeNotice = {
  /** First line, for example "Package type created." */
  heading: string;
  warnings: string[];
};

type PackageTypeNoticeStore = {
  notice: PackageTypeNotice | null;
  setNotice: (notice: PackageTypeNotice) => void;
  /** Return the pending notice and clear it, so it shows once. */
  takeNotice: () => PackageTypeNotice | null;
};

/** Hands warnings from an import to the edit page that opens next. */
export const usePackageTypeNoticeStore = create<PackageTypeNoticeStore>((set, get) => ({
  notice: null,
  setNotice: (notice) => set({ notice }),
  takeNotice: () => {
    const { notice } = get();
    if (notice) set({ notice: null });
    return notice;
  },
}));
