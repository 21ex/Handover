import { useRef } from 'react';
import { formatDate, RATING_WORDS, rooms } from '../../../shared/compare';
import type { Inspection, Item } from '../../../shared/types';
import { api } from '../../api';
import { Button, ConditionScale } from '../../design';
import { useInspection } from '../../useInspection';
import './MoveIn.css';

export function MoveInScreen() {
  const { inspection } = useInspection();
  return inspection ? <Record inspection={inspection} /> : <Start />;
}

function LoadButtons({ again }: { again?: boolean }) {
  const { inspection, busy, run } = useInspection();
  const picker = useRef<HTMLInputElement>(null);

  const load = (file?: File) => {
    const started = inspection?.items.some((item) => item.moveOut);
    if (started && !confirm('Loading a file starts over and clears the move-out, photos and labels. Continue?')) return;
    run(() => api.loadMoveIn(file));
  };

  return (
    <>
      <input
        ref={picker}
        type="file"
        accept=".xlsx"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) load(file);
        }}
      />
      <Button kind={again ? 'quiet' : 'main'} disabled={busy} onClick={() => picker.current?.click()}>
        {again ? 'Load a different file' : 'Choose the Excel file'}
      </Button>
      {!again && (
        <Button disabled={busy} onClick={() => load()}>
          Use apartment 210
        </Button>
      )}
    </>
  );
}

function Start() {
  return (
    <section className="start on-dark">
      <div>
        <h1>
          See what changed between <span className="nowrap">move-in</span> and <span className="nowrap">move-out.</span>
        </h1>
        <p>Load the move-in record, walk through the apartment with your phone, then finish the report at your desk.</p>
        <div className="start__actions">
          <LoadButtons />
        </div>
      </div>
      <div className="start__scale" aria-hidden>
        <ConditionScale moveIn={5} moveOut={2} />
      </div>
    </section>
  );
}

function Record({ inspection }: { inspection: Inspection }) {
  const list = rooms(inspection.items);
  const unrated = inspection.items.filter((item) => item.moveIn.rating === null).length;
  return (
    <div className="record">
      <aside className="record__about">
        <h1>
          {inspection.building} <span className="record__unit">Apartment {inspection.unit}</span>
        </h1>
        <dl>
          <div>
            <dt>Moved in</dt>
            <dd>{formatDate(inspection.moveInDate)}</dd>
          </div>
          <div>
            <dt>Moved out</dt>
            <dd>{formatDate(inspection.moveOutDate)}</dd>
          </div>
          <div>
            <dt>Move-in record</dt>
            <dd>
              {inspection.items.length} items in {list.length} rooms
              {unrated > 0 && `, ${unrated} not rated`}
            </dd>
          </div>
        </dl>
        <div className="record__actions">
          <a className="btn btn--main" href="#/move-out">
            Start the move-out
          </a>
          <LoadButtons again />
        </div>
      </aside>
      <div>
        {list.map(({ room, items }) => (
          <section key={room} className="record__room" aria-labelledby={`room-${items[0]!.id}`}>
            <h2 id={`room-${items[0]!.id}`}>{room}</h2>
            <ul>
              {items.map((item) => (
                <Row key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Row({ item }: { item: Item }) {
  const { rating, note, photos } = item.moveIn;
  const age = /^\d/.test(item.ageAtMoveIn) ? `${item.ageAtMoveIn} old` : item.ageAtMoveIn;
  return (
    <li className="row">
      <div className="row__what">
        <p className="row__name">{item.check}</p>
        <p className="muted small">
          {age}
          {note && `. ${note}`}
        </p>
      </div>
      {photos[0] && <img className="row__photo" src={photos[0].url} alt={`${item.check} at move-in`} />}
      <p className="row__rating">
        {rating === null ? (
          <span className="muted small">Not rated</span>
        ) : (
          <>
            <span className="row__number">{rating}</span>
            <span className="muted small">{RATING_WORDS[rating]}</span>
          </>
        )}
      </p>
    </li>
  );
}
