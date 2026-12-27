import type { Directive } from 'vue'
import Sortable from 'sortablejs'

/** What the sidebar panel lets its category rows change. */
export interface SidebarTreeOps {
  renameCategory: (id: string, label: string) => void
  removeCategory: (id: string) => void
  placeCategory: (id: string, parentId: string | null, index: number) => void
  placeScene: (sceneId: string, categoryId: string | null, index?: number) => void
  dropCategory: (drop: SidebarDrop) => void
  dropScene: (drop: SidebarDrop) => void
}

export interface SidebarDrop { item: HTMLElement; to: HTMLElement; index: number }

interface SortBinding {
  /** Lists sharing a group accept each other's rows. */
  group: string
  /** Inside a category: a category that has its own categories can't go in. */
  nested?: boolean
  onDrop: (drop: SidebarDrop) => void
}

const live = new WeakMap<HTMLElement, { sortable: Sortable; binding: SortBinding }>()

/**
 * Drag to reorder by the ⠿ handle. The dropped row goes back where it was and
 * the new place is handed to onDrop: the data then redraws the list.
 */
export const vSidebarSort: Directive<HTMLElement, SortBinding> = {
  mounted(el, { value }) {
    const state = { binding: value } as { sortable: Sortable; binding: SortBinding }
    state.sortable = Sortable.create(el, {
      group: {
        name: value.group,
        put: (_to, from, dragged) => (from.options.group as any)?.name === value.group
          && !(value.nested && dragged.querySelector('[data-parent] > li')),
      },
      handle: '.sb-grip',
      animation: 140,
      forceFallback: true,
      fallbackOnBody: true,
      fallbackTolerance: 4,
      onEnd: (evt) => {
        const { from, to, item, oldIndex, newIndex } = evt
        if (oldIndex === undefined || newIndex === undefined || (from === to && oldIndex === newIndex)) return
        item.remove()
        from.insertBefore(item, from.children[oldIndex] ?? null)
        state.binding.onDrop({ item, to, index: newIndex })
      },
    })
    live.set(el, state)
  },
  updated(el, { value }) {
    const state = live.get(el)
    if (state) state.binding = value
  },
  beforeUnmount(el) {
    live.get(el)?.sortable.destroy()
    live.delete(el)
  },
}
