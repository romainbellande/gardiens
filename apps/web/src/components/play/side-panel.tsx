import { Button } from "@gardiens/ui/components/button";
import {
	type createSheetHandle,
	Sheet,
	SheetClose,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "@gardiens/ui/components/sheet";
import { useBlocker } from "@tanstack/react-router";
import { type LucideIcon, X } from "lucide-react";
import { useRef, useState } from "react";

/** Lets a button elsewhere on the page open a panel too. */
export type PanelHandle = ReturnType<typeof createSheetHandle>;

/**
 * A button, and what it opens over the page: the whole screen on a phone. The page
 * stays as it is underneath, the picked Choice included.
 */
export function SidePanel({
	action,
	icon: Icon,
	title,
	handle,
	children,
}: {
	/** What the button says. */
	action: string;
	icon: LucideIcon;
	title: string;
	handle?: PanelHandle;
	children: React.ReactNode;
}) {
	const [isOpen, setIsOpen] = useState(false);
	// Over the whole screen of a phone, going back means closing. Leaving the page
	// would lose the picked Choice.
	useBlocker({
		shouldBlockFn: ({ action }) => {
			if (action !== "BACK") return false;
			setIsOpen(false);
			return true;
		},
		disabled: !isOpen,
		enableBeforeUnload: false,
	});
	const heading = useRef<HTMLHeadingElement>(null);

	return (
		<Sheet handle={handle} open={isOpen} onOpenChange={setIsOpen}>
			<SheetTrigger render={<Button variant="outline" />}>
				<Icon aria-hidden />
				{action}
			</SheetTrigger>
			<SheetContent
				showCloseButton={false}
				// Not a button: from the title, the arrow keys scroll the panel.
				initialFocus={heading}
				className="overflow-y-auto overscroll-contain text-base/relaxed data-[side=right]:w-full data-[side=right]:border-l-0 motion-reduce:transition-none data-[side=right]:sm:max-w-2xl data-[side=right]:sm:border-l"
			>
				<div className="bg-popover sticky top-0 z-10 flex items-center justify-between gap-4 border-b py-3 pr-2 pl-4 sm:pr-4 sm:pl-8">
					<SheetTitle
						ref={heading}
						tabIndex={-1}
						// The page has its own, out of reach while the panel is open.
						render={<h1>{title}</h1>}
						className="text-xl outline-none"
					/>
					<SheetClose render={<Button variant="ghost" />}>
						<X aria-hidden />
						Fermer
					</SheetClose>
				</div>
				<div className="px-4 pt-8 pb-16 sm:px-8">{children}</div>
			</SheetContent>
		</Sheet>
	);
}
