import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';

export interface CommandPaletteItem {
  id: string;
  label: string;
  description?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CommandPaletteItem[];
}

export function CommandPalette({ open, onOpenChange, items }: CommandPaletteProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="nexus-command-overlay" />
        <Dialog.Content className="nexus-command-content" aria-describedby={undefined}>
          <Dialog.Title className="nexus-sr-only">Palette de commandes</Dialog.Title>
          <Command label="Commandes NEXUS">
            <Command.Input placeholder="Rechercher une commande…" autoFocus />
            <Command.List>
              <Command.Empty>Aucune commande correspondante.</Command.Empty>
              {items.map((item) => (
                <Command.Item
                  key={item.id}
                  value={`${item.label} ${item.description ?? ''}`}
                  onSelect={() => {
                    item.onSelect();
                    onOpenChange(false);
                  }}
                >
                  <span>{item.label}</span>
                  {item.description && <small>{item.description}</small>}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
