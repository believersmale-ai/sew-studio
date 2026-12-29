export const QUALITY_CHECKS = ["Measurements and fit","Seams and stitching","Finishing and pressing","Fastenings and closures","Fabric condition and cleanliness","Design and client specifications"] as const;
export type QualityResult = "pass" | "fail" | "not_applicable";
