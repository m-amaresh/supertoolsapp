import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { faAlignLeft } from "@fortawesome/free-solid-svg-icons/faAlignLeft";
import { faArrowDownAZ } from "@fortawesome/free-solid-svg-icons/faArrowDownAZ";
import { faAsterisk } from "@fortawesome/free-solid-svg-icons/faAsterisk";
import { faAtom } from "@fortawesome/free-solid-svg-icons/faAtom";
import { faBoxOpen } from "@fortawesome/free-solid-svg-icons/faBoxOpen";
import { faCalculator } from "@fortawesome/free-solid-svg-icons/faCalculator";
import { faCalendarDays } from "@fortawesome/free-solid-svg-icons/faCalendarDays";
import { faCalendarWeek } from "@fortawesome/free-solid-svg-icons/faCalendarWeek";
import { faClock } from "@fortawesome/free-solid-svg-icons/faClock";
import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
import { faCodeCompare } from "@fortawesome/free-solid-svg-icons/faCodeCompare";
import { faCodeMerge } from "@fortawesome/free-solid-svg-icons/faCodeMerge";
import { faCompress } from "@fortawesome/free-solid-svg-icons/faCompress";
import { faDatabase } from "@fortawesome/free-solid-svg-icons/faDatabase";
import { faDiagramProject } from "@fortawesome/free-solid-svg-icons/faDiagramProject";
import { faDroplet } from "@fortawesome/free-solid-svg-icons/faDroplet";
import { faEarthAmericas } from "@fortawesome/free-solid-svg-icons/faEarthAmericas";
import { faEraser } from "@fortawesome/free-solid-svg-icons/faEraser";
import { faFileCode } from "@fortawesome/free-solid-svg-icons/faFileCode";
import { faFileImage } from "@fortawesome/free-solid-svg-icons/faFileImage";
import { faFileLines } from "@fortawesome/free-solid-svg-icons/faFileLines";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faFileSignature } from "@fortawesome/free-solid-svg-icons/faFileSignature";
import { faFingerprint } from "@fortawesome/free-solid-svg-icons/faFingerprint";
import { faFont } from "@fortawesome/free-solid-svg-icons/faFont";
import { faGlobe } from "@fortawesome/free-solid-svg-icons/faGlobe";
import { faHandshake } from "@fortawesome/free-solid-svg-icons/faHandshake";
import { faHashtag } from "@fortawesome/free-solid-svg-icons/faHashtag";
import { faHeading } from "@fortawesome/free-solid-svg-icons/faHeading";
import { faImages } from "@fortawesome/free-solid-svg-icons/faImages";
import { faKey } from "@fortawesome/free-solid-svg-icons/faKey";
import { faLayerGroup } from "@fortawesome/free-solid-svg-icons/faLayerGroup";
import { faLink } from "@fortawesome/free-solid-svg-icons/faLink";
import { faListCheck } from "@fortawesome/free-solid-svg-icons/faListCheck";
import { faListOl } from "@fortawesome/free-solid-svg-icons/faListOl";
import { faLock } from "@fortawesome/free-solid-svg-icons/faLock";
import { faMobileScreenButton } from "@fortawesome/free-solid-svg-icons/faMobileScreenButton";
import { faNetworkWired } from "@fortawesome/free-solid-svg-icons/faNetworkWired";
import { faPalette } from "@fortawesome/free-solid-svg-icons/faPalette";
import { faParagraph } from "@fortawesome/free-solid-svg-icons/faParagraph";
import { faPen } from "@fortawesome/free-solid-svg-icons/faPen";
import { faPenNib } from "@fortawesome/free-solid-svg-icons/faPenNib";
import { faQrcode } from "@fortawesome/free-solid-svg-icons/faQrcode";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { faRotateRight } from "@fortawesome/free-solid-svg-icons/faRotateRight";
import { faScissors } from "@fortawesome/free-solid-svg-icons/faScissors";
import { faShield } from "@fortawesome/free-solid-svg-icons/faShield";
import { faSignature } from "@fortawesome/free-solid-svg-icons/faSignature";
import { faSitemap } from "@fortawesome/free-solid-svg-icons/faSitemap";
import { faStamp } from "@fortawesome/free-solid-svg-icons/faStamp";
import { faTableCellsLarge } from "@fortawesome/free-solid-svg-icons/faTableCellsLarge";
import { faTicket } from "@fortawesome/free-solid-svg-icons/faTicket";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { ToolIconKey } from "@/lib/tools";

const iconByKey: Record<ToolIconKey, IconDefinition> = {
  hash: faHashtag,
  key: faKey,
  fingerprint: faFingerprint,
  alignLeft: faAlignLeft,
  code2: faCode,
  calculator: faCalculator,
  heading2: faHeading,
  link2: faLink,
  ticket: faTicket,
  shield: faShield,
  lock: faLock,
  penLine: faPen,
  fileCode: faFileCode,
  arrowLeftRight: faRightLeft,
  palette: faPalette,
  workflow: faDiagramProject,
  gitCompareArrows: faCodeCompare,
  aLargeSmall: faFont,
  asterisk: faAsterisk,
  clock: faClock,
  calendarDays: faCalendarDays,
  networkWired: faNetworkWired,
  globe: faGlobe,
  qrcode: faQrcode,
  filePdf: faFilePdf,
  layerGroup: faLayerGroup,
  scissors: faScissors,
  compress: faCompress,
  rotate: faRotateRight,
  fileImage: faFileImage,
  images: faImages,
  eraser: faEraser,
  signature: faSignature,
  tableCells: faTableCellsLarge,
  fileLines: faFileLines,
  stamp: faStamp,
  database: faDatabase,
  arrowDownAZ: faArrowDownAZ,
  paragraph: faParagraph,
  listOl: faListOl,
  droplet: faDroplet,
  mobileScreen: faMobileScreenButton,
  earthAmericas: faEarthAmericas,
  calendarWeek: faCalendarWeek,
  atom: faAtom,
  boxOpen: faBoxOpen,
  handshake: faHandshake,
  penNib: faPenNib,
  fileSignature: faFileSignature,
  codeMerge: faCodeMerge,
  sitemap: faSitemap,
  listCheck: faListCheck,
};

export function ToolIcon({
  icon,
  className,
}: {
  icon: ToolIconKey;
  className?: string;
}) {
  return (
    <FontAwesomeIcon
      icon={iconByKey[icon]}
      className={className}
      aria-hidden="true"
    />
  );
}
