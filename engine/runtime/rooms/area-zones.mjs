// Geographic US area codes, including territories. Offline estimate only.
// NANPA public NPA report, snapshot of 2026-10-18. https://www.nanpa.com/reports/npa-reports
// A portable number does not establish location. Return all common zones for ambiguous areas.
const codes=new Map()
for(const [codesInGroup,zones] of [
  ['907',['America/Anchorage','America/Adak']],
  ['205 210 214 217 218 224 225 228 235 251 254 256 262 274 281 309 312 314 316 318 319 320 325 327 331 334 337 346 353 361 402 405 409 414 417 430 432 447 457 464 469 471 479 483 501 504 507 512 515 531 534 539 557 563 572 573 580 601 608 612 615 618 621 629 630 636 641 651 659 660 662 682 708 712 713 715 726 730 731 737 763 769 773 779 806 815 816 817 830 832 847 861 870 872 901 903 913 918 920 924 936 938 940 945 952 956 972 975 979 985',['America/Chicago']],
  ['684',['Pacific/Pago_Pago']],
  ['480 520 602 623',['America/Phoenix']],
  ['928',['America/Denver','America/Phoenix']],
  ['206 209 213 253 279 310 323 341 350 357 360 369 408 415 424 425 442 503 509 510 530 559 562 564 619 626 628 650 657 661 669 702 707 714 725 738 747 760 805 818 820 831 837 840 858 909 916 925 949 951 971',['America/Los_Angeles']],
  ['670 671',['Pacific/Guam']],
  ['303 307 385 406 435 505 575 719 720 748 801 970 983',['America/Denver']],
  ['201 202 203 207 212 215 216 220 223 227 229 231 234 239 240 248 252 260 267 269 272 276 283 301 302 304 305 313 315 317 321 324 326 329 330 332 336 339 347 351 352 363 380 386 401 404 407 410 412 413 419 434 436 440 443 445 463 465 470 472 475 478 484 502 508 513 516 517 518 540 551 561 567 570 571 582 585 586 603 607 609 610 614 616 617 624 631 640 645 646 656 667 678 679 680 681 686 689 703 704 706 716 717 718 724 727 728 732 734 740 743 754 757 762 765 770 771 772 774 781 786 802 803 804 810 813 814 821 826 828 835 838 839 843 845 848 854 856 857 859 860 862 863 864 865 878 904 908 910 912 914 917 919 929 934 937 941 943 947 948 954 959 973 978 980 984 989',['America/New_York']],
  ['219 270 364 423 448 574 606 729 812 850 906 930 931',['America/New_York','America/Chicago']],
  ['808',['Pacific/Honolulu']],
  ['208 458 541 775 986',['America/Denver','America/Los_Angeles']],
  ['308 605 620 701 785 915',['America/Chicago','America/Denver']],
  ['340 787 939',['America/Puerto_Rico']],
])for(const code of codesInGroup.split(' '))codes.set(code,zones)

// Normalize only unambiguous NANP formats. Local 10-digit numbers are
// interpreted as US numbers for this estimate. Do not infer a single zone
// from an area spanning two time zones.
export function estimatedZones(value){
  if(typeof value!=='string'||value.length>128)return []
  const raw=value.trim().replace(/\s*(?:ext\.?|x|#)\s*\d{1,10}$/i,'')
  if(!/^\+?[0-9() .\-\s]+$/.test(raw))return []
  let digits=raw.replace(/\D/g,'')
  if(raw.startsWith('+')&&!/^1\d{10}$/.test(digits))return []
  if(!raw.startsWith('+')&&digits.startsWith('001'))digits=digits.slice(2)
  if(/^1\d{10}$/.test(digits))digits=digits.slice(1)
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits)?codes.get(digits.slice(0,3))??[]:[]
}
