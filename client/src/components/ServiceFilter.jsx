import Icon from './Icon.jsx';
import ServiceTile from './ServiceTile.jsx';

export default function ServiceFilter({ services, serviceId, onChange }) {
  return (
    <div className="qtabs history-service-tabs" role="group" aria-label="Filter by service">
      <button type="button" className="qtab" aria-pressed={serviceId === ''} onClick={() => onChange('')}>
        <span className="tile tint-blue" aria-hidden="true"><Icon name="layout-grid" /></span>
        All services
      </button>
      {services.map(service => (
        <button type="button" className="qtab" key={service.id} aria-pressed={serviceId === service.id} onClick={() => onChange(service.id)}>
          <ServiceTile service={service} />
          {service.name}
        </button>
      ))}
    </div>
  );
}
