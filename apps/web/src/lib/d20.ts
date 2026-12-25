type Vector = [number, number, number];
/** Three axes: the rows of a rotation. */
type Matrix = [Vector, Vector, Vector];

const PHI = (1 + Math.sqrt(5)) / 2;

// The solid measures 1 from its centre to a corner. x goes right, y up and z
// towards the Player, who looks at the table from above.
const CORNERS = (
	[
		[0, 1, PHI],
		[1, PHI, 0],
		[PHI, 0, 1],
		[0, 1, -PHI],
		[1, -PHI, 0],
		[-PHI, 0, 1],
		[0, -1, PHI],
		[-1, PHI, 0],
		[PHI, 0, -1],
		[0, -1, -PHI],
		[-1, -PHI, 0],
		[-PHI, 0, -1],
	] satisfies Vector[]
).map(normalize);

/** The corners of each face, from 1 to 20, numbered as on a real die: opposite faces add up to 21. */
const FACES = [
	[9, 10, 11],
	[0, 1, 7],
	[4, 6, 10],
	[1, 3, 8],
	[3, 7, 11],
	[2, 4, 8],
	[5, 10, 11],
	[0, 2, 6],
	[4, 8, 9],
	[0, 5, 6],
	[3, 8, 9],
	[0, 5, 7],
	[3, 9, 11],
	[1, 2, 8],
	[5, 7, 11],
	[2, 4, 6],
	[5, 6, 10],
	[1, 3, 7],
	[4, 9, 10],
	[0, 1, 2],
].map((corners, index) => {
	const [a, b, c] = corners.map((corner) => CORNERS[corner]) as Matrix;
	const centre = scale(add(add(a, b), c), 1 / 3);
	const normal = normalize(centre);
	const up = normalize(add(a, scale(centre, -1)));
	return {
		number: index + 1,
		corners: [a, b, c],
		centre,
		/** Turns the face to the Player, its number upright. */
		axes: [cross(up, normal), up, normal] satisfies Matrix,
	};
});

const LIGHT = normalize([-0.45, 0.6, 0.66]);

// The die comes in from the left, slightly downhill.
const HEADING = normalize([1, -0.22, 0]);
const ROLLING_AXIS = cross([0, 0, 1], HEADING);

/** How far the die turns on its way, in radians, and over what distance. */
const ROLL_ANGLE = 13;
const ROLL_DISTANCE = 3.8;

// It rolls until STOP, tips a little past its last face, and rocks back on it.
const STOP = 0.78;
const ROCK_ANGLE = 0.22;
const ROCK_SPEED = 2.5 * Math.PI;
const STOP_SPEED = (ROCK_ANGLE * ROCK_SPEED * STOP) / (1 - STOP);

/** When the die leaves the table and falls back, and how high it goes. */
const BOUNCES = [
	{ from: -0.18, to: 0.22, height: 1 },
	{ from: 0.22, to: 0.44, height: 0.4 },
	{ from: 0.44, to: 0.58, height: 0.12 },
];

/**
 * A twenty-sided die on its way to a number it was given, `progress` going from 0
 * (thrown) to 1 (at rest, that number up). Same number, same way: nothing is
 * drawn at random here. Lengths are in radii of the die, y goes down as in SVG.
 */
export function rollD20(value: number, progress: number) {
	const target = FACES[value - 1];
	if (!target) throw new RangeError(`No face ${value} on this die`);

	const angle = angleLeft(progress);
	const spin = Math.max(angle, 0) * 0.12;
	const turn = (vector: Vector) =>
		rotate(
			rotate(
				target.axes.map((axis) => dot(axis, vector)) as Vector,
				[0, 0, 1],
				spin,
			),
			ROLLING_AXIS,
			-angle,
		);

	const travel = (-angle / ROLL_ANGLE) * ROLL_DISTANCE;
	return {
		x: travel * HEADING[0],
		y: -travel * HEADING[1],
		/** Above the table, from 0 to 1. */
		height: heightAt(progress),
		/** Those the Player can see. The solid is convex: none hides another. */
		faces: FACES.flatMap(({ number, corners, centre, axes }) => {
			const [right, up, normal] = axes.map(turn) as Matrix;
			if (normal[2] <= 0.001) return [];
			const [x, y] = turn(centre);
			return {
				number,
				points: corners
					.map(turn)
					.map(([x, y]) => `${x.toFixed(4)},${(-y).toFixed(4)}`)
					.join(" "),
				/** Lays a text centred on the origin on the face. */
				transform: `matrix(${[right[0], -right[1], -up[0], up[1], x, -y].map((n) => n.toFixed(4)).join(" ")})`,
				/** From 0 to 1. */
				light: Math.max(0, dot(normal, LIGHT)),
			};
		}),
	};
}

/** What the die still has to turn, in radians. Negative past its last face. */
function angleLeft(progress: number) {
	if (progress < STOP) {
		const left = 1 - progress / STOP;
		return STOP_SPEED * left + (ROLL_ANGLE - STOP_SPEED) * left ** 2.2;
	}
	const rocked = (progress - STOP) / (1 - STOP);
	return (
		-ROCK_ANGLE *
		Math.exp(-3 * rocked) *
		(1 - rocked) *
		Math.sin(ROCK_SPEED * rocked)
	);
}

function heightAt(progress: number) {
	const bounce = BOUNCES.find(({ to }) => progress < to);
	if (!bounce) return 0;
	const { from, to, height } = bounce;
	const flown = (progress - from) / (to - from);
	return 4 * height * flown * (1 - flown);
}

function add(a: Vector, b: Vector): Vector {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale([x, y, z]: Vector, by: number): Vector {
	return [x * by, y * by, z * by];
}

function dot(a: Vector, b: Vector) {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vector, b: Vector): Vector {
	return [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
}

function normalize(vector: Vector): Vector {
	return scale(vector, 1 / Math.sqrt(dot(vector, vector)));
}

/** Around an axis of length 1, counterclockwise when it points at the Player. */
function rotate(vector: Vector, axis: Vector, angle: number): Vector {
	const cos = Math.cos(angle);
	return add(
		add(scale(vector, cos), scale(cross(axis, vector), Math.sin(angle))),
		scale(axis, dot(axis, vector) * (1 - cos)),
	);
}
