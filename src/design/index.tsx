// Shared components. Parts B, C and D use these and don't add their own styles for the same job.
import { ArrowUp, CircleQuestionMark, Footprints, Hammer, Info, Minus, TriangleAlert, Wrench } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LABEL_NAMES, RATING_WORDS } from '../../shared/compare';
import type { Item, Label, Rating, Side } from '../../shared/types';
import './tokens.css';
import './components.css';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** main: the one gold button on a screen. quiet: a text button. */
  kind?: 'main' | 'line' | 'quiet';
  wide?: boolean;
};

export function Button({ kind = 'line', wide, className = '', ...rest }: ButtonProps) {
  return <button type="button" className={`btn btn--${kind} ${wide ? 'btn--wide' : ''} ${className}`} {...rest} />;
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`panel ${className}`}>{children}</div>;
}

const TAGS = {
  wear: [Footprints, LABEL_NAMES.wear],
  damage: [Hammer, LABEL_NAMES.damage],
  maintenance: [Wrench, LABEL_NAMES.maintenance],
  unsure: [CircleQuestionMark, 'Unsure'],
  better: [ArrowUp, 'Improved'],
  none: [Minus, 'No label needed'],
  unsafe: [TriangleAlert, 'Unsafe'],
} as const;

export function LabelTag({ kind }: { kind: Label | 'unsure' | 'better' | 'none' | 'unsafe' }) {
  const [Icon, name] = TAGS[kind];
  return (
    <span className={`tag tag--${kind}`}>
      <Icon size={15} strokeWidth={2.2} aria-hidden />
      {name}
    </span>
  );
}

const describe = (rating: Rating | null | undefined) =>
  rating === undefined ? 'not entered yet' : rating === null ? 'not rated' : `${rating}, ${RATING_WORDS[rating]}`;

/** The signature element. Outlined marker is move-in, gold marker is move-out. */
export function ConditionScale({ moveIn, moveOut }: { moveIn: Rating | null; moveOut?: Rating | null }) {
  const x = (rating: number) => 14 + (rating - 1) * 58;
  const both = moveIn !== null && moveOut !== null && moveOut !== undefined;
  const same = both && moveIn === moveOut;
  const diamond = (at: number, size: number) => `M${at} ${14 - size}L${at + size} 14L${at} ${14 + size}L${at - size} 14Z`;
  return (
    <span className="scale">
      <svg viewBox="0 0 260 46" role="img" aria-label={`Move-in ${describe(moveIn)}. Move-out ${describe(moveOut)}.`}>
        <line className="scale__line" x1={x(1)} x2={x(5)} y1="14" y2="14" />
        {([1, 2, 3, 4, 5] as const).map((rating) => (
          <g key={rating}>
            <line className="scale__tick" x1={x(rating)} x2={x(rating)} y1="10" y2="18" />
            <text
              className={`scale__number ${rating === moveIn || rating === moveOut ? 'scale__number--on' : ''}`}
              x={x(rating)}
              y="41"
            >
              {rating}
            </text>
          </g>
        ))}
        {both && !same && (
          <line
            className={moveOut < moveIn ? 'scale__drop' : 'scale__rise'}
            x1={x(moveIn)}
            x2={x(moveOut)}
            y1="14"
            y2="14"
          />
        )}
        {moveIn !== null && <path className="scale__in" d={diamond(x(moveIn), same ? 13 : 8)} />}
        {moveOut != null && <path className="scale__out" d={diamond(x(moveOut), 8)} />}
      </svg>
      {(moveIn === null || moveOut === null) && (
        <span className="scale__caption">
          {moveIn === null && moveOut === null
            ? 'Not rated on either date'
            : moveIn === null
              ? 'Not rated at move-in'
              : 'Not rated at move-out'}
        </span>
      )}
    </span>
  );
}

export function RatingPicker({
  value,
  onChange,
  name,
  label = 'Condition now',
}: {
  value: Rating | null;
  onChange: (rating: Rating) => void;
  /** Must be different for each item, such as `rating-${item.id}`. */
  name: string;
  label?: string;
}) {
  return (
    <fieldset>
      <legend className="visually-hidden">{label}</legend>
      <div className="rating">
        {([1, 2, 3, 4, 5] as const).map((rating) => (
          <label key={rating} className="rating__option">
            <input type="radio" name={name} checked={value === rating} onChange={() => onChange(rating)} />
            <span className="rating__number">{rating}</span>
            <span className="rating__word">{RATING_WORDS[rating]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PhotoSlot({ side, when, what }: { side: Side | null; when: string; what: string }) {
  const photo = side?.photos[0];
  return (
    <figure className="pair__slot">
      <div className="pair__frame">
        {photo ? <img src={photo.url} alt={`${what} at ${when.toLowerCase()}`} /> : `No ${when.toLowerCase()} photo`}
      </div>
      <figcaption>{when}</figcaption>
    </figure>
  );
}

export function PhotoPair({ item }: { item: Item }) {
  return (
    <div className="pair">
      <PhotoSlot side={item.moveIn} when="Move-in" what={item.check} />
      <PhotoSlot side={item.moveOut} when="Move-out" what={item.check} />
    </div>
  );
}

export function ItemHeader({ item, children }: { item: Item; children?: ReactNode }) {
  return (
    <div className="item-header">
      <h3>{item.check}</h3>
      {children}
    </div>
  );
}

export function RoomNav({
  rooms,
  current,
  onChoose,
}: {
  rooms: { room: string; done: number; total: number }[];
  current: string;
  onChoose: (room: string) => void;
}) {
  return (
    <nav className="room-nav" aria-label="Rooms">
      {rooms.map(({ room, done, total }) => (
        <button key={room} type="button" aria-current={room === current} onClick={() => onChoose(room)}>
          {room}
          <span className="room-nav__count">
            {done}/{total}
          </span>
        </button>
      ))}
    </nav>
  );
}

export function Banner({
  kind = 'info',
  children,
  action,
}: {
  kind?: 'info' | 'problem';
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon = kind === 'problem' ? TriangleAlert : Info;
  return (
    <div className={`banner banner--${kind}`} role={kind === 'problem' ? 'alert' : 'status'}>
      <Icon size={20} aria-hidden />
      <div>{children}</div>
      {action && <div className="banner__action">{action}</div>}
    </div>
  );
}

export function EmptyState({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <h1>{title}</h1>
      <p>{children}</p>
      {actions && <div className="empty__actions">{actions}</div>}
    </div>
  );
}
