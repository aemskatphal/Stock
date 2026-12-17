import type { Org } from "@/lib/department";
import { MasterNamePicker } from "./MasterNamePicker";

type Props = {
  org: Org;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowAdd?: boolean;
  className?: string;
  disabled?: boolean;
};

/** Department picker backed by the org-scoped `departments` master table. */
export function DepartmentPicker({ placeholder = "Search or select…", ...props }: Props) {
  return (
    <MasterNamePicker
      {...props}
      table="departments"
      label="Department"
      plural="departments"
      placeholder={placeholder}
    />
  );
}
