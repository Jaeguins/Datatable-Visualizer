const KEY_META = {
  PK: { label: 'PK', cls: 'pk' },
  FK: { label: 'FK', cls: 'fk' },
  GK: { label: 'GK', cls: 'gk' },
}

export default function ColumnRow({ column }) {
  const { name, type, keys = [] } = column
  return (
    <div className="column-row">
      <span className="key-badges">
        {['PK', 'FK', 'GK'].map(k =>
          keys.includes(k)
            ? <span key={k} className={`key-badge ${KEY_META[k].cls}`}>{KEY_META[k].label}</span>
            : null
        )}
      </span>
      <span className="col-type">{type}</span>
      <span className="col-sep">:</span>
      <span className="col-name">{name}</span>
    </div>
  )
}
