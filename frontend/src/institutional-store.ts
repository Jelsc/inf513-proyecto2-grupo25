import { createContext, useContext } from 'react'

export type InstitutionalValues = { name: string; faculty: string; career: string; description: string; address: string; phone: string; email: string; website: string; public_policy: string }
export const institutionalDefaults: InstitutionalValues = {
  name: 'Universidad Autónoma Gabriel René Moreno', faculty: 'Facultad de Ciencias Económicas y Empresariales', career: 'Carrera de Administración de Empresas', description: 'Repositorio académico de la carrera.', address: 'Ciudad Universitaria, Av. Busch entre 2.º y 3.er anillo, Módulo 255, 1.er piso', phone: '(591) 3-3577783', email: '', website: 'https://www.uagrm.edu.bo', public_policy: '',
}
export const Institution = createContext({ values: institutionalDefaults, loading: true, error: false })
export function useInstitution() { return useContext(Institution) }
