/** The text of an Event, as the book prints it. */
export function StoryText({ text }: { text: string }) {
	return (
		<div className="text-story max-w-measure flex flex-col gap-5 font-serif wrap-anywhere">
			{text.split(/\n{2,}/).map((paragraph, index) => (
				<p key={index} className="whitespace-pre-line">
					{paragraph}
				</p>
			))}
		</div>
	);
}
