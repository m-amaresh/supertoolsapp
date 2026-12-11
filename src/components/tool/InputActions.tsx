import { faPaste } from "@fortawesome/free-solid-svg-icons/faPaste";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Button } from "@/components/ui/button";

export function InputActions({
  onPaste,
  onClear,
}: {
  onPaste: () => void;
  onClear?: () => void;
}) {
  return (
    <div className="ml-auto flex flex-wrap items-center gap-1">
      {onClear && (
        <Button type="button" size="sm" variant="ghost" onClick={onClear}>
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          Clear
        </Button>
      )}
      <Button type="button" size="sm" variant="ghost" onClick={onPaste}>
        <FontAwesomeIcon icon={faPaste} aria-hidden="true" />
        Paste
      </Button>
    </div>
  );
}
