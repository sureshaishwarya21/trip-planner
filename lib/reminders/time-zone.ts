/**
 * Quiet hours for texts: 9am to 8pm in the recipient's local time. Local time
 * comes from the profile's time zone, else the phone's area code (US and
 * Canada), else the organizer's, else Pacific (the cabin trip's home).
 */

export const QUIET_START_HOUR = 9;
export const QUIET_END_HOUR = 20;
export const DEFAULT_TIME_ZONE = "America/Los_Angeles";

const ZONES: Record<string, string> = {
  "America/Los_Angeles":
    "209 213 279 310 323 341 350 408 415 424 442 510 530 559 562 619 626 628 650 657 661 669 707 714 747 760 805 818 820 831 840 858 909 916 925 949 951 206 253 360 425 509 564 458 503 541 971 702 725 775",
  "America/Denver": "303 719 720 970 983 385 435 801 505 575 406 307 208 986 915",
  "America/Phoenix": "480 520 602 623 928",
  "America/Chicago":
    "210 214 254 281 325 346 361 409 430 432 469 512 682 713 726 737 806 817 830 832 903 936 940 945 956 972 979 217 224 309 312 331 447 464 618 630 708 730 773 779 815 847 872 218 320 507 612 651 763 952 262 274 414 534 608 715 920 314 417 557 573 636 660 816 975 319 515 563 641 712 316 620 785 913 308 402 531 405 539 572 580 918 327 479 501 870 225 318 337 504 985 228 601 662 769 205 251 256 334 659 938 615 629 731 901 931 701 605 270 850",
  "America/New_York":
    "212 315 332 347 516 518 585 607 631 646 680 716 718 838 845 914 917 929 934 201 551 609 640 732 848 856 862 908 973 215 223 267 272 412 445 484 570 582 610 717 724 814 835 878 339 351 413 508 617 774 781 857 978 203 475 860 959 401 603 802 207 302 240 301 410 443 667 202 276 434 540 571 703 757 804 826 948 304 681 252 336 704 743 828 910 919 980 984 803 839 843 854 864 229 404 470 478 678 706 762 770 912 943 239 305 321 324 352 386 407 448 561 645 656 689 727 728 754 772 786 813 863 904 941 954 216 220 234 283 326 330 380 419 436 440 513 567 614 740 937 231 248 269 313 517 586 616 679 734 810 906 947 989 219 260 317 463 574 765 812 930 364 502 606 859 423 865",
  "America/Anchorage": "907",
  "Pacific/Honolulu": "808",
  "America/Toronto": "416 647 437 905 289 365 613 343 519 226 548 705 249 807 514 438 450 579 418 581 819 873 367",
  "America/Vancouver": "604 778 236 250 672",
  "America/Edmonton": "403 587 780 825 368",
  "America/Winnipeg": "204 431",
  "America/Regina": "306 639",
  "America/Halifax": "902 782",
  "America/Moncton": "506",
  "America/St_Johns": "709",
};
const BY_CODE = new Map(Object.entries(ZONES).flatMap(([zone, codes]) => codes.split(" ").map((c) => [c, zone] as const)));

/** The time zone for a US or Canadian number (+1XXX...), or null. */
export function timeZoneForPhone(phone: string | null | undefined): string | null {
  const m = phone?.match(/^\+1(\d{3})\d{7}$/);
  return m ? (BY_CODE.get(m[1]) ?? null) : null;
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function recipientTimeZone(p: { timeZone?: string | null; phone?: string | null }, organizerTimeZone?: string | null): string {
  if (isValidTimeZone(p.timeZone)) return p.timeZone;
  return timeZoneForPhone(p.phone) ?? (isValidTimeZone(organizerTimeZone) ? organizerTimeZone : DEFAULT_TIME_ZONE);
}

/** The hour (0 to 23) and date (YYYY-MM-DD) at `now` in a time zone. */
export function localNow(now: Date, tz: string): { hour: number; date: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { hour: Number(parts.hour), date: `${parts.year}-${parts.month}-${parts.day}` };
}

/** True between 9am and 8pm local. A send outside waits for the next run inside. */
export function okToText(now: Date, tz: string): boolean {
  const { hour } = localNow(now, tz);
  return hour >= QUIET_START_HOUR && hour < QUIET_END_HOUR;
}
