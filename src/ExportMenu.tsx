import { tr } from './i18n';
import { Menu } from './Menu';

interface Props {
  disabled: boolean;
  onCsv: () => void;
  onPng: () => void;
}

export function ExportMenu({ disabled, onCsv, onPng }: Props) {
  return (
    <Menu label={tr('Exportar', 'Export')} className="export-menu">
      {(close) => {
        const choose = (action: () => void) => {
          action();
          close();
        };
        return (
          <>
            <button onClick={() => choose(onCsv)} disabled={disabled}>
              CSV
            </button>
            <button onClick={() => choose(onPng)} disabled={disabled}>
              PNG
            </button>
          </>
        );
      }}
    </Menu>
  );
}
